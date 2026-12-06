import NetworkDevice from '~/server/models/NetworkDevice';
import CctvCamera from '~/server/models/CctvCamera';
import { probeOnvifWsDiscovery } from '~/server/services/network/onvif-discovery.service';
import { probeSadpDiscovery } from '~/server/services/network/sadp-discovery.service';
import { probeRtspService, probeHttpBanner } from '~/server/services/network/cctv-detection.service';
import { probeTcpPort, readArpTableMap } from '~/server/services/network/ip-scanner.service';
import { detectHostNetworkInterfaces } from '~/server/services/network/network-interface.service';
import { lookupOuiVendor } from '~/server/utils/oui-vendor';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		// 1. Run active ONVIF WS-Discovery (UDP 3702) + Hikvision/EZVIZ SADP (UDP 37020) in parallel
		const [onvifMatches, sadpMatches, arpMap] = await Promise.all([
			probeOnvifWsDiscovery({ timeoutMs: 2500 }),
			probeSadpDiscovery({ timeoutMs: 2500 }),
			readArpTableMap(),
		]);

		const hostIface = detectHostNetworkInterfaces().find((i) => i.isPrivate);
		const now = new Date();

		const upsertFromDiscovery = async (ipAddress: string, data: {
			onvifMatch?: (typeof onvifMatches)[number];
			sadpMatch?: (typeof sadpMatches)[number];
		}) => {
			const mac = data.sadpMatch?.macAddress || arpMap.get(ipAddress);
			const oui = lookupOuiVendor(mac);
			const [rtsp554, rtsp8554, http80, sdk8000, onvif8899, tapo2020] =
				await Promise.all([
					probeRtspService(ipAddress, 554, 800),
					probeRtspService(ipAddress, 8554, 600),
					probeHttpBanner(ipAddress, 80, false, 800),
					probeTcpPort(ipAddress, 8000, 600),
					probeTcpPort(ipAddress, 8899, 600),
					probeTcpPort(ipAddress, 2020, 600),
				]);

			const openServices: Array<{ port: number; protocol: 'tcp' | 'udp'; service: string }> = [];
			if (rtsp554.supported) openServices.push({ port: 554, protocol: 'tcp', service: 'rtsp' });
			if (rtsp8554.supported) openServices.push({ port: 8554, protocol: 'tcp', service: 'rtsp-alt' });
			if (http80.serverHeader || http80.title) openServices.push({ port: 80, protocol: 'tcp', service: 'http' });
			if (sdk8000) openServices.push({ port: 8000, protocol: 'tcp', service: 'hikvision-sdk' });
			if (onvif8899) openServices.push({ port: 8899, protocol: 'tcp', service: 'onvif-http' });
			if (tapo2020) openServices.push({ port: 2020, protocol: 'tcp', service: 'tapo-onvif' });
			if (data.onvifMatch) openServices.push({ port: 3702, protocol: 'udp', service: 'onvif-ws-discovery' });
			if (data.sadpMatch) openServices.push({ port: 37020, protocol: 'udp', service: 'hikvision-sadp' });

			const indicators: string[] = [];
			let score = 0;
			if (data.onvifMatch) {
				score += 45;
				indicators.push('ONVIF WS-Discovery match (UDP 3702)');
			}
			if (data.sadpMatch) {
				score += 50;
				indicators.push(
					`Hikvision/EZVIZ SADP Discovery verified (${data.sadpMatch.modelName || 'UDP 37020'})`,
				);
			}
			if (rtsp554.supported || rtsp8554.supported) {
				score += 35;
				indicators.push('RTSP service verified');
			}
			if (oui.likelyCamera) {
				score += 30;
				indicators.push(`MAC OUI vendor CCTV (${oui.vendor})`);
			}
			if (sdk8000) {
				score += 25;
				indicators.push('Port SDK kamera (8000) terbuka');
			}

			const manufacturer =
				data.sadpMatch?.manufacturer ||
				data.onvifMatch?.manufacturer ||
				http80.manufacturerHint ||
				(oui.vendor !== 'Unknown' ? oui.vendor : 'IP Camera');

			const modelName =
				data.sadpMatch?.modelName ||
				data.onvifMatch?.modelName ||
				'IP Camera';

			await NetworkDevice.findOneAndUpdate(
				{ ipAddress },
				{
					$set: {
						ipAddress,
						macAddress: mac || undefined,
						hostname: data.onvifMatch?.deviceName || modelName,
						vendor: manufacturer,
						deviceType: 'cctv',
						status: 'online',
						subnet: hostIface?.subnet,
						openServices,
						cctvScore: Math.min(100, score),
						cctvIndicators: indicators,
						onvifSupported: Boolean(data.onvifMatch) || onvif8899 || tapo2020,
						onvifEndpoint: data.onvifMatch?.onvifEndpoint,
						rtspSupported: rtsp554.supported || rtsp8554.supported,
						manufacturer,
						modelName,
						firmwareVersion: data.sadpMatch?.firmwareVersion,
						lastSeen: now,
						metadata: {
							sadpSerial: data.sadpMatch?.serialNumber,
							ezvizMode: data.sadpMatch?.isEzviz,
						},
					},
				},
				{ upsert: true },
			);
		};

		const byIp = new Map<
			string,
			{ onvifMatch?: (typeof onvifMatches)[number]; sadpMatch?: (typeof sadpMatches)[number] }
		>();
		for (const m of onvifMatches) {
			byIp.set(m.ipAddress, { ...byIp.get(m.ipAddress), onvifMatch: m });
		}
		for (const s of sadpMatches) {
			byIp.set(s.ipAddress, { ...byIp.get(s.ipAddress), sadpMatch: s });
		}

		await Promise.all(
			Array.from(byIp.entries()).map(([ip, info]) => upsertFromDiscovery(ip, info)),
		);

		// 2. Fetch all network devices classified as CCTV (score >= 45)
		const candidates = await NetworkDevice.find({
			$or: [{ deviceType: 'cctv' }, { cctvScore: { $gte: 45 } }],
		})
			.sort({ status: 1, cctvScore: -1, lastSeen: -1 })
			.lean();

		const ips = candidates.map((c) => c.ipAddress);
		const registered = await CctvCamera.find({ ipAddress: { $in: ips } }).lean();
		const registeredByIp = new Map(registered.map((r) => [r.ipAddress, r]));

		const items = candidates.map((dev) => ({
			...dev,
			registeredCamera: registeredByIp.get(dev.ipAddress) || null,
		}));

		await recordNetworkAudit({
			action: 'cctv_discovery',
			event,
			targetType: 'camera',
			summary: `Menjalankan ONVIF/SADP/RTSP CCTV Discovery: ${onvifMatches.length} ONVIF, ${sadpMatches.length} SADP merespon, ${items.length} kandidat CCTV`,
			status: 'success',
		});

		return sendSuccess(event, {
			onvifRespondersCount: onvifMatches.length,
			sadpRespondersCount: sadpMatches.length,
			candidates: items,
		});
	} catch (err: any) {
		console.error('[CCTV Discovery Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menjalankan CCTV discovery',
		);
	}
});
