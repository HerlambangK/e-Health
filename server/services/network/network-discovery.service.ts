import pLimit from 'p-limit';
import NetworkScan from '~/server/models/NetworkScan';
import NetworkDevice from '~/server/models/NetworkDevice';
import NetworkInterface from '~/server/models/NetworkInterface';
import CctvCamera from '~/server/models/CctvCamera';
import { lookupOuiVendor } from '~/server/utils/oui-vendor';
import {
	assertSubnetApprovedForScan,
	detectHostNetworkInterfaces,
} from './network-interface.service';
import { probeOnvifWsDiscovery, type OnvifDiscoveryMatch } from './onvif-discovery.service';
import { probeSadpDiscovery, type SadpDiscoveryMatch } from './sadp-discovery.service';
import { probeSsdpDiscovery } from './ssdp-mdns-discovery.service';
import { assessDeviceSecurity } from './security-assessment.service';
import { runAutonomousCctvPipeline } from './autonomous-pipeline.service';
import {
	pingHost,
	readArpTableMap,
	resolveHostnameSafe,
	scanHostPorts,
} from './ip-scanner.service';
import {
	classifyNetworkDevice,
	probeHttpBanner,
	probeRtspService,
} from './cctv-detection.service';

// Active background scan controllers keyed by scanId
const activeScanControllers = new Map<string, AbortController>();

function emitSocketEvent(event: string, payload: any) {
	const io = (globalThis as any).__io;
	if (io) {
		io.emit(event, payload);
	}
}

export function isScanJobRunning(scanId: string): boolean {
	return activeScanControllers.has(scanId);
}

export async function stopNetworkScanJob(scanId: string) {
	const controller = activeScanControllers.get(scanId);
	if (controller) {
		controller.abort();
		activeScanControllers.delete(scanId);
	}

	const scan = await NetworkScan.findByIdAndUpdate(
		scanId,
		{
			$set: {
				scanStatus: 'stopped',
				completedAt: new Date(),
			},
		},
		{ new: true },
	).lean();

	if (scan) {
		emitSocketEvent('network:scan-stopped', {
			scanId: String(scan._id),
			subnet: scan.subnet,
			progress: scan.progress,
		});
	}

	return scan;
}

export async function startNetworkScanJob(params: {
	subnet: string;
	interfaceName?: string;
	createdBy?: string;
}) {
	const { parsed, iface } = await assertSubnetApprovedForScan(params.subnet);

	// Rate limit / prevent overlapping active scan on the same subnet
	const existingRunning = await NetworkScan.findOne({
		subnet: parsed.cidr,
		scanStatus: { $in: ['queued', 'running'] },
	}).lean();

	if (existingRunning && activeScanControllers.has(String(existingRunning._id))) {
		throw new Error(
			`Pemindaian untuk subnet ${parsed.cidr} masih berjalan. Hentikan terlebih dahulu atau tunggu selesai.`,
		);
	}

	const scan = await NetworkScan.create({
		subnet: parsed.cidr,
		interfaceName: params.interfaceName || iface.name,
		scanStatus: 'running',
		progress: 0,
		scannedHosts: 0,
		totalHosts: parsed.hostCount,
		startedAt: new Date(),
		source: 'server',
		createdBy: params.createdBy,
	});

	const scanId = String(scan._id);
	const abortController = new AbortController();
	activeScanControllers.set(scanId, abortController);

	// Run discovery asynchronously in background without blocking HTTP response
	void executeBackgroundScan({
		scanId,
		subnet: parsed.cidr,
		hosts: parsed.hosts,
		signal: abortController.signal,
	});

	return scan.toObject();
}

async function executeBackgroundScan(params: {
	scanId: string;
	subnet: string;
	hosts: string[];
	signal: AbortSignal;
}) {
	const { scanId, subnet, hosts, signal } = params;
	const discoveredIps = new Set<string>();
	let scannedHosts = 0;
	let cctvDetectedCount = 0;

	try {
		emitSocketEvent('network:scan-progress', {
			scanId,
			subnet,
			scanStatus: 'running',
			progress: 2,
			scannedHosts: 0,
			totalHosts: hosts.length,
			onlineDevices: 0,
			cctvDetected: 0,
		});

		// Step 1: Run LAN ONVIF WS-Discovery (UDP 3702), Hikvision/EZVIZ SADP (UDP 37020), and SSDP (UDP 1900) concurrently
		const [onvifList, sadpList, ssdpList] = await Promise.all([
			probeOnvifWsDiscovery({ timeoutMs: 2000 }),
			probeSadpDiscovery({ timeoutMs: 2000 }),
			probeSsdpDiscovery(1800),
		]);
		const onvifMap = new Map<string, OnvifDiscoveryMatch>();
		for (const item of onvifList) {
			onvifMap.set(item.ipAddress, item);
		}
		const sadpMap = new Map<string, SadpDiscoveryMatch>();
		for (const item of sadpList) {
			sadpMap.set(item.ipAddress, item);
		}
		const ssdpMap = new Map<string, (typeof ssdpList)[number]>();
		for (const item of ssdpList) {
			ssdpMap.set(item.ipAddress, item);
		}

		const localHostIps = new Set(
			detectHostNetworkInterfaces().map((iface) => iface.ipAddress),
		);

		// Step 2: Concurrent ping + fast port check across approved hosts (max 24 concurrent)
		const limit = pLimit(24);
		const candidateResults: Array<{
			ip: string;
			latencyMs?: number;
			openServices: Awaited<ReturnType<typeof scanHostPorts>>;
			onvifMatch?: OnvifDiscoveryMatch;
			sadpMatch?: SadpDiscoveryMatch;
		}> = [];

		await Promise.all(
			hosts.map((ip) =>
				limit(async () => {
					if (signal.aborted) return;

					const pingRes = await pingHost(ip, 650);
					let openServices: Awaited<ReturnType<typeof scanHostPorts>> = [];

					// If ICMP blocked (common on Windows/cameras), still check key camera/HTTP ports for ONVIF/SADP matches or alive hosts
					if (pingRes.alive || onvifMap.has(ip) || sadpMap.has(ip)) {
						openServices = await scanHostPorts(ip);
					} else {
						// Quick probe of common camera & server ports for ICMP-silent LAN devices
						openServices = await scanHostPorts(ip, [
							{ port: 80, service: 'http' },
							{ port: 443, service: 'https' },
							{ port: 554, service: 'rtsp' },
							{ port: 8554, service: 'rtsp-alt' },
							{ port: 8000, service: 'hikvision-sdk' },
							{ port: 8080, service: 'http-alt' },
							{ port: 8899, service: 'onvif-http' },
							{ port: 2020, service: 'tapo-onvif' },
							{ port: 37777, service: 'dahua-sdk' },
							{ port: 22, service: 'ssh' },
						]);
					}

					const isReachable =
						pingRes.alive ||
						openServices.length > 0 ||
						onvifMap.has(ip) ||
						sadpMap.has(ip);
					if (isReachable) {
						discoveredIps.add(ip);
						candidateResults.push({
							ip,
							latencyMs: pingRes.latencyMs,
							openServices,
							onvifMatch: onvifMap.get(ip),
							sadpMatch: sadpMap.get(ip),
						});
					}

					scannedHosts++;
					if (scannedHosts % 12 === 0 || scannedHosts === hosts.length) {
						const pct = Math.min(85, Math.round((scannedHosts / hosts.length) * 85));
						await NetworkScan.updateOne(
							{ _id: scanId },
							{
								$set: {
									progress: pct,
									scannedHosts,
									onlineDevices: discoveredIps.size,
								},
							},
						);
						emitSocketEvent('network:scan-progress', {
							scanId,
							subnet,
							scanStatus: 'running',
							progress: pct,
							scannedHosts,
							totalHosts: hosts.length,
							onlineDevices: discoveredIps.size,
							cctvDetected: cctvDetectedCount,
						});
					}
				}),
			),
		);

		if (signal.aborted) return;

		// Step 3: Read OS ARP table once after pings populated ARP cache
		const arpMap = await readArpTableMap();

		// Step 4: Deep probe RTSP, HTTP banners, reverse DNS, and classify each active host
		const enrichLimit = pLimit(8);
		const bulkOps: any[] = [];
		const discoveredNow = new Date();

		await Promise.all(
			candidateResults.map((host) =>
				enrichLimit(async () => {
					if (signal.aborted) return;

					const sadpMatch = host.sadpMatch;
					const macAddress = arpMap.get(host.ip) || sadpMatch?.macAddress;
					const ouiInfo = lookupOuiVendor(macAddress);
					const hostname = await resolveHostnameSafe(host.ip);

					// Unicast ONVIF probe if multicast missed it (e.g. different VLAN or UDP 8899/554)
					let onvifMatch = host.onvifMatch;
					const openPortSet = new Set(host.openServices.map((s) => s.port));
					if (
						!onvifMatch &&
						(openPortSet.has(554) || openPortSet.has(8899) || openPortSet.has(8000))
					) {
						const unicast = await probeOnvifWsDiscovery({
							targetIp: host.ip,
							timeoutMs: 900,
						});
						if (unicast.length > 0) onvifMatch = unicast[0];
					}

					// Probe RTSP handshake if 554/8554 open (skip local host running MediaMTX gateway)
					let rtspProbe;
					if (!localHostIps.has(host.ip)) {
						if (openPortSet.has(554)) {
							rtspProbe = await probeRtspService(host.ip, 554);
						} else if (openPortSet.has(8554)) {
							rtspProbe = await probeRtspService(host.ip, 8554);
						}
					}

					// Probe HTTP banner if 80/8080 open
					let httpBanner;
					if (openPortSet.has(80)) {
						httpBanner = await probeHttpBanner(host.ip, 80, false);
					} else if (openPortSet.has(8080)) {
						httpBanner = await probeHttpBanner(host.ip, 8080, false);
					}

					const classification = localHostIps.has(host.ip)
						? {
								deviceType: 'server' as const,
								deviceRole: 'unknown' as const,
								confidenceLevel: 'Unknown Device' as const,
								cctvScore: 0,
								indicators: [],
								rtspSupported: false,
								onvifSupported: false,
								onvifEndpoint: undefined,
								manufacturer: 'Local Server Host',
								modelName: undefined,
								firmwareVersion: undefined,
							}
						: classifyNetworkDevice({
								openServices: host.openServices,
								ouiInfo,
								onvifMatch,
								sadpMatch,
								rtspProbe,
								httpBanner,
								hostname,
							});

					const ssdpHint = ssdpMap.get(host.ip);
					if (ssdpHint?.isCameraHint && !localHostIps.has(host.ip)) {
						classification.indicators.push(
							`SSDP Camera Service (${ssdpHint.server || ssdpHint.st || 'UPnP'})`,
						);
						if (classification.deviceType !== 'cctv' && classification.cctvScore >= 20) {
							classification.deviceType = 'cctv';
							classification.confidenceLevel = 'Probable Camera';
						}
					}

					if (classification.deviceType === 'cctv') {
						cctvDetectedCount++;
					}

					const secAssessment = assessDeviceSecurity({
						deviceType: classification.deviceType,
						ipAddress: host.ip,
						openServices: host.openServices,
						rtspSupported: classification.rtspSupported,
						rtspRequiresAuth: rtspProbe?.requiresAuth,
						onvifSupported: classification.onvifSupported,
						firmwareVersion: classification.firmwareVersion,
						manufacturer: classification.manufacturer,
					});

					const docPayload = {
						ipAddress: host.ip,
						macAddress: macAddress || undefined,
						hostname: hostname || onvifMatch?.deviceName || sadpMatch?.modelName || undefined,
						vendor:
							classification.manufacturer ||
							ouiInfo.vendor ||
							'Unknown',
						deviceType: classification.deviceType,
						deviceRole: classification.deviceRole,
						confidenceLevel: classification.confidenceLevel,
						status: 'online' as const,
						subnet,
						openServices: host.openServices,
						latencyMs: host.latencyMs,
						cctvScore: classification.cctvScore,
						cctvIndicators: classification.indicators,
						onvifSupported: classification.onvifSupported,
						onvifEndpoint: classification.onvifEndpoint,
						rtspSupported: classification.rtspSupported,
						manufacturer: classification.manufacturer,
						modelName: classification.modelName,
						firmwareVersion: classification.firmwareVersion,
						securityAssessment: secAssessment,
						lastScanId: scanId,
						lastSeen: discoveredNow,
						metadata: {
							httpServer: httpBanner?.serverHeader,
							httpTitle: httpBanner?.title,
							rtspServer: rtspProbe?.serverHeader,
							sadpSerial: sadpMatch?.serialNumber,
							ssdpServer: ssdpHint?.server,
						},
					};

					bulkOps.push({
						updateOne: {
							filter: { ipAddress: host.ip },
							update: { $set: docPayload },
							upsert: true,
						},
					});

					emitSocketEvent('network:device-discovered', {
						scanId,
						device: docPayload,
					});
				}),
			),
		);

		if (signal.aborted) return;

		if (bulkOps.length > 0) {
			await NetworkDevice.bulkWrite(bulkOps);
		}

		// Mark previously known devices in this exact subnet that did NOT respond as offline
		await NetworkDevice.updateMany(
			{
				subnet,
				ipAddress: { $nin: Array.from(discoveredIps) },
			},
			{
				$set: { status: 'offline' },
			},
		);

		// Sync status of any registered CCTV cameras on this subnet
		const onlineIps = Array.from(discoveredIps);
		if (onlineIps.length > 0) {
			await CctvCamera.updateMany(
				{ ipAddress: { $in: onlineIps } },
				{ $set: { lastSeen: discoveredNow } },
			);
		}

		// Run autonomous identification -> security assessment -> vault auth -> MediaMTX gateway pipeline
		await runAutonomousCctvPipeline({ targetSubnet: subnet });

		await NetworkInterface.updateOne(
			{ subnet },
			{ $set: { lastScanAt: discoveredNow } },
		);

		await NetworkScan.updateOne(
			{ _id: scanId },
			{
				$set: {
					scanStatus: 'completed',
					progress: 100,
					scannedHosts: hosts.length,
					completedAt: discoveredNow,
					totalDevices: discoveredIps.size,
					onlineDevices: discoveredIps.size,
					cctvDetected: cctvDetectedCount,
				},
			},
		);

		emitSocketEvent('network:scan-completed', {
			scanId,
			subnet,
			scanStatus: 'completed',
			progress: 100,
			totalDevices: discoveredIps.size,
			onlineDevices: discoveredIps.size,
			cctvDetected: cctvDetectedCount,
			completedAt: discoveredNow,
		});
	} catch (err: any) {
		console.error('[NetworkDiscovery] Scan error:', err);
		if (!signal.aborted) {
			await NetworkScan.updateOne(
				{ _id: scanId },
				{
					$set: {
						scanStatus: 'failed',
						completedAt: new Date(),
						errorMessage: err?.message || 'Pemindaian jaringan gagal',
					},
				},
			);
			emitSocketEvent('network:scan-failed', {
				scanId,
				subnet,
				error: err?.message || 'Pemindaian jaringan gagal',
			});
		}
	} finally {
		activeScanControllers.delete(scanId);
	}
}
