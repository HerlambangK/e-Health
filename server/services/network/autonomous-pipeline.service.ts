import pLimit from 'p-limit';
import NetworkDevice from '~/server/models/NetworkDevice';
import CctvCamera from '~/server/models/CctvCamera';
import CameraCredentialProfile from '~/server/models/CameraCredentialProfile';
import {
	buildAuthenticatedUrl,
	decryptSecret,
	encryptSecret,
	maskStreamUrl,
} from '~/server/utils/network-security';
import { fetchOnvifDeviceDetails } from './onvif-discovery.service';
import { testRtspConnection } from './camera-connection.service';
import { pingHost, probeTcpPort } from './ip-scanner.service';
import { assessDeviceSecurity } from './security-assessment.service';
import {
	ensureMediaMtxPath,
	getStreamingGatewayCapabilities,
	inspectStreamWithFfprobe,
} from './rtsp-streaming-gateway.service';
import { discoverNvrChannels } from './nvr-discovery.service';
import { recordNetworkAudit } from './audit.service';

export interface AutonomousPipelineResult {
	processedCandidates: number;
	nvrDevicesDetected: number;
	nvrChannelsDiscovered: number;
	autoConnectedCameras: number;
	authRequiredCameras: number;
	protocolUnavailableCameras: number;
	summary: Array<{
		ipAddress: string;
		channelNumber: number;
		deviceRole: string;
		cameraName: string;
		confidenceLevel: string;
		authState: string;
		diagnosticCode: string;
		monitoringEnabled: boolean;
		securitySeverity: string;
	}>;
}

function getVendorCandidateStreamPaths(
	manufacturer?: string,
	metadata?: Record<string, any>,
): { main: string; sub?: string } {
	const m = (manufacturer || '').toLowerCase();
	if (m.includes('ezviz') || metadata?.ezvizMode) {
		return { main: '/h264_stream' };
	}
	if (m.includes('hikvision')) {
		return {
			main: '/Streaming/Channels/101',
			sub: '/Streaming/Channels/102',
		};
	}
	if (m.includes('dahua')) {
		return {
			main: '/cam/realmonitor?channel=1&subtype=0',
			sub: '/cam/realmonitor?channel=1&subtype=1',
		};
	}
	if (m.includes('tp-link') || m.includes('tapo')) {
		return { main: '/stream1', sub: '/stream2' };
	}
	if (m.includes('axis')) {
		return { main: '/axis-media/media.amp' };
	}
	return { main: '/stream1', sub: '/stream2' };
}

/**
 * Autonomous pipeline:
 * IDENTIFY -> CLASSIFY -> ASSESS -> AUTHENTICATE (from Admin Vault ONLY) -> CONNECT -> STREAM -> MONITOR
 */
export async function runAutonomousCctvPipeline(options?: {
	targetSubnet?: string;
	actor?: { id?: string; email?: string; role?: string };
}): Promise<AutonomousPipelineResult> {
	const filter: Record<string, any> = {
		$or: [
			{ deviceType: 'cctv' },
			{ confidenceLevel: { $in: ['Confirmed Camera', 'Probable Camera'] } },
		],
	};
	if (options?.targetSubnet) {
		filter.subnet = options.targetSubnet;
	}

	const [candidates, rawVaultProfiles, gatewayCaps] = await Promise.all([
		NetworkDevice.find(filter).sort({ cctvScore: -1 }).lean(),
		CameraCredentialProfile.find({ isActive: true })
			.select('+usernameEncrypted +passwordEncrypted')
			.sort({ priority: 1 })
			.lean(),
		getStreamingGatewayCapabilities(),
	]);

	const vaultProfiles = rawVaultProfiles.map((vp) => ({
		id: String(vp._id),
		label: vp.label,
		vendorScope: (vp.vendorScope || 'all').toLowerCase(),
		subnetScope: vp.subnetScope || 'all',
		username: decryptSecret(vp.usernameEncrypted),
		password: decryptSecret(vp.passwordEncrypted),
	}));

	// Prioritize NVR/DVR recorders before standalone IP cameras per Section 5
	const roleRank = (role?: string) => (role === 'nvr' ? 0 : role === 'dvr' ? 1 : 2);
	const orderedCandidates = [...candidates].sort(
		(a, b) => roleRank(a.deviceRole) - roleRank(b.deviceRole),
	);

	const limit = pLimit(4);
	const summary: AutonomousPipelineResult['summary'] = [];
	let nvrDevicesDetected = 0;
	let nvrChannelsDiscovered = 0;
	let autoConnectedCameras = 0;
	let authRequiredCameras = 0;
	let protocolUnavailableCameras = 0;

	await Promise.all(
		orderedCandidates.map((dev) =>
			limit(async () => {
				const existingCam = await CctvCamera.findOne({
					ipAddress: dev.ipAddress,
					$or: [{ channelNumber: 1 }, { channelNumber: { $exists: false } }],
				}).select('+rtspUrlEncrypted +credentialsReference');

				const openPorts = new Set((dev.openServices || []).map((s) => s.port));
				const has554 = openPorts.has(554) || (await probeTcpPort(dev.ipAddress, 554, 600));
				const has8554 = !has554 && (openPorts.has(8554) || (await probeTcpPort(dev.ipAddress, 8554, 600)));
				const rtspPort = has554 ? 554 : has8554 ? 8554 : existingCam?.port || 554;
				const httpPort = openPorts.has(80) ? 80 : openPorts.has(8080) ? 8080 : existingCam?.httpPort || 80;
				const rtspReachable = has554 || has8554;
				const deviceRole =
					dev.deviceRole && dev.deviceRole !== 'unknown' ? dev.deviceRole : 'camera';
				if (deviceRole === 'nvr' || deviceRole === 'dvr') {
					nvrDevicesDetected++;
				}

				const defaultPaths = getVendorCandidateStreamPaths(
					dev.manufacturer || dev.vendor,
					dev.metadata,
				);

				let selectedPath = existingCam?.streamPath || defaultPaths.main;
				let subPath = defaultPaths.sub;
				let detectedProfiles = existingCam?.streamProfiles || [];
				let firmwareVersion = dev.firmwareVersion || existingCam?.firmwareVersion;
				let manufacturer = dev.manufacturer || dev.vendor || existingCam?.manufacturer || 'Unknown';
				let modelName = dev.modelName || existingCam?.modelName || 'IP Camera';

				// Build ordered list of ONLY authorized credential sets (existing camera creds first, then matching vault profiles — NEVER default passwords)
				const authCandidates: Array<{
					source: 'camera' | 'vault';
					vaultId?: string;
					username: string;
					password: string;
				}> = [];

				if (existingCam?.hasCredentials && existingCam.credentialsReference) {
					const u = decryptSecret(existingCam.credentialsReference.usernameEncrypted);
					const p = decryptSecret(existingCam.credentialsReference.passwordEncrypted);
					if (u) authCandidates.push({ source: 'camera', username: u, password: p });
				}

				for (const vp of vaultProfiles) {
					const vendorMatch =
						vp.vendorScope === 'all' ||
						manufacturer.toLowerCase().includes(vp.vendorScope);
					const subnetMatch =
						vp.subnetScope === 'all' || dev.subnet === vp.subnetScope;
					if (vendorMatch && subnetMatch && vp.username) {
						authCandidates.push({
							source: 'vault',
							vaultId: vp.id,
							username: vp.username,
							password: vp.password,
						});
					}
				}

				let authState:
					| 'authenticated'
					| 'open_unauthenticated'
					| 'authentication_required'
					| 'authentication_failed'
					| 'protocol_unavailable' = 'protocol_unavailable';
				let diagnosticCode:
					| 'ok'
					| 'ip_unreachable'
					| 'port_unavailable'
					| 'onvif_unsupported'
					| 'rtsp_unsupported'
					| 'authentication_required'
					| 'authentication_failed'
					| 'stream_profile_unavailable'
					| 'codec_unsupported'
					| 'gateway_error'
					| 'network_timeout' = 'rtsp_unsupported';

				let chosenAuth: { username: string; password: string } | null = null;
				let rtspTestMessage = '';
				let latencyMs = dev.latencyMs || 0;
				let codec = existingCam?.codec;
				let resolution = existingCam?.resolution;
				let rtspRequiresAuth: boolean | undefined = undefined;
				let rawOnvifProfiles: Array<{ name: string; token: string; encoding?: string; resolution?: string; rtspUrl?: string }> = [];

				// Step 1: ONVIF GetProfiles & GetStreamUri intelligence
				if (dev.onvifSupported && dev.onvifEndpoint) {
					const credsToTry = authCandidates.length > 0 ? authCandidates : [{ source: 'camera' as const, username: '', password: '' }];
					for (const cred of credsToTry) {
						try {
							const onvifInfo = await fetchOnvifDeviceDetails(
								dev.onvifEndpoint,
								cred.username || undefined,
								cred.password || undefined,
							);
							if (onvifInfo.manufacturer) manufacturer = onvifInfo.manufacturer;
							if (onvifInfo.modelName) modelName = onvifInfo.modelName;
							if (onvifInfo.firmwareVersion) firmwareVersion = onvifInfo.firmwareVersion;
							if (onvifInfo.profiles.length > 0) {
								rawOnvifProfiles = onvifInfo.profiles;
								detectedProfiles = onvifInfo.profiles.map((p, idx) => {
									let rtspPath: string | undefined;
									if (p.rtspUrl) {
										try {
											const u = new URL(p.rtspUrl);
											rtspPath = u.pathname + u.search;
										} catch {
											// ignore
										}
									}
									return {
										name: p.name,
										token: p.token,
										streamRole: idx === 0 ? ('main' as const) : ('sub' as const),
										resolution: p.resolution,
										encoding: p.encoding,
										rtspPath,
									};
								});
								if (detectedProfiles[0]?.rtspPath) {
									selectedPath = detectedProfiles[0].rtspPath;
								}
								if (detectedProfiles[1]?.rtspPath) {
									subPath = detectedProfiles[1].rtspPath;
								}
								if (detectedProfiles[0]?.resolution) resolution = detectedProfiles[0].resolution;
								if (detectedProfiles[0]?.encoding) codec = detectedProfiles[0].encoding;
								if (cred.username) chosenAuth = { username: cred.username, password: cred.password };
								break;
							}
						} catch {
							// continue to next authorized profile
						}
					}
				}

				// Step 2: RTSP Connection Intelligence
				let testSucceeded = false;
				if (rtspReachable) {
					const probeUrl = `rtsp://${dev.ipAddress}:${rtspPort}${selectedPath}`;

					// First check unauthenticated DESCRIBE once to determine if auth is required
					const openRes = await testRtspConnection({ rtspUrl: probeUrl });
					latencyMs = openRes.latencyMs;

					if (openRes.success) {
						testSucceeded = true;
						rtspRequiresAuth = false;
						authState = 'open_unauthenticated';
						diagnosticCode = 'ok';
						rtspTestMessage = openRes.message;
						codec = openRes.codec || codec;
						resolution = openRes.resolution || resolution;
					} else if (openRes.requiresAuth) {
						rtspRequiresAuth = true;
						if (authCandidates.length === 0) {
							authState = 'authentication_required';
							diagnosticCode = 'authentication_required';
							rtspTestMessage =
								'Kamera membutuhkan autentikasi resmi. Tambahkan kredensial di Credential Vault atau halaman Detail Kamera.';
						} else {
							let anyAccepted = false;
							for (const cred of authCandidates) {
								const authRes = await testRtspConnection({
									rtspUrl: probeUrl,
									username: cred.username,
									password: cred.password,
								});
								latencyMs = authRes.latencyMs;
								if (authRes.success) {
									anyAccepted = true;
									testSucceeded = true;
									chosenAuth = {
										username: cred.username,
										password: cred.password,
									};
									authState = 'authenticated';
									diagnosticCode = 'ok';
									rtspTestMessage = authRes.message;
									codec = authRes.codec || codec;
									resolution = authRes.resolution || resolution;
									if (cred.vaultId) {
										await CameraCredentialProfile.updateOne(
											{ _id: cred.vaultId },
											{ $set: { lastUsedAt: new Date() } },
										);
									}
									break;
								}
							}
							if (!anyAccepted) {
								authState = 'authentication_failed';
								diagnosticCode = 'authentication_failed';
								rtspTestMessage =
									'Kredensial pada Vault / konfigurasi ditolak kamera (401/403). Perbarui kredensial resmi administrator.';
							}
						}
					} else {
						// Timeout / unsupported path
						authState = 'authentication_required';
						diagnosticCode = openRes.message.toLowerCase().includes('timeout')
							? 'network_timeout'
							: 'stream_profile_unavailable';
						rtspTestMessage = openRes.message;
					}
				} else {
					const pingAlive = dev.status === 'online' || (await pingHost(dev.ipAddress, 500)).alive;
					authState = 'protocol_unavailable';
					diagnosticCode = pingAlive
						? openPorts.has(8000) || openPorts.has(9010)
							? 'rtsp_unsupported'
							: 'port_unavailable'
						: 'ip_unreachable';
					rtspTestMessage = pingAlive
						? `Perangkat ${dev.ipAddress} aktif di jaringan, tetapi port RTSP ${rtspPort} tertutup/tidak didukung firmware.`
						: `Perangkat ${dev.ipAddress} tidak dapat dijangkau di jaringan lokal.`;
				}

				// Real FFprobe codec & resolution inspection when RTSP connected & metadata incomplete
				if (testSucceeded && (!codec || !resolution)) {
					const rawUrl = `rtsp://${dev.ipAddress}:${rtspPort}${selectedPath}`;
					const authedProbeUrl = chosenAuth?.username
						? buildAuthenticatedUrl(rawUrl, chosenAuth.username, chosenAuth.password)
						: rawUrl;
					const mediaInfo = await inspectStreamWithFfprobe(authedProbeUrl);
					if (mediaInfo.codec && !codec) codec = mediaInfo.codec;
					if (mediaInfo.resolution && !resolution) resolution = mediaInfo.resolution;
				}

				if (testSucceeded) autoConnectedCameras++;
				else if (
					authState === 'authentication_required' ||
					authState === 'authentication_failed'
				) {
					authRequiredCameras++;
				} else {
					protocolUnavailableCameras++;
				}

				const hasCredentials = Boolean(chosenAuth?.username || existingCam?.hasCredentials);
				const secAssessment = assessDeviceSecurity({
					deviceType: 'cctv',
					ipAddress: dev.ipAddress,
					openServices: dev.openServices || [],
					rtspSupported: rtspReachable,
					rtspRequiresAuth,
					onvifSupported: dev.onvifSupported,
					hasCredentialsConfigured: hasCredentials,
					firmwareVersion,
					manufacturer,
					protocol: dev.onvifSupported ? 'onvif' : 'rtsp',
				});

				// Discover NVR/DVR multi-channel streams if NVR/DVR role or multi-channel ONVIF detected
				const discoveredChannels =
					deviceRole === 'nvr' || deviceRole === 'dvr' || rawOnvifProfiles.length > 2
						? await discoverNvrChannels({
								ipAddress: dev.ipAddress,
								rtspPort,
								httpPort,
								manufacturer,
								deviceRole,
								username: chosenAuth?.username,
								password: chosenAuth?.password,
								onvifProfiles: rawOnvifProfiles,
							})
						: [];

				if (discoveredChannels.length > 0) {
					nvrChannelsDiscovered += discoveredChannels.length;
				}

				// Update security assessment & channel count back onto NetworkDevice
				await NetworkDevice.updateOne(
					{ _id: dev._id },
					{
						$set: {
							deviceRole,
							securityAssessment: secAssessment,
							...(discoveredChannels.length > 0
								? { detectedChannels: discoveredChannels.length }
								: {}),
						},
					},
				);

				const baseName =
					existingCam?.cameraName ||
					(dev.hostname && dev.hostname !== dev.ipAddress
						? `${dev.hostname} (${dev.ipAddress})`
						: modelName && modelName !== 'Generic IP Camera'
							? `${manufacturer} ${modelName} (${dev.ipAddress})`
							: `CCTV ${dev.ipAddress}`);

				const channelsToPersist =
					discoveredChannels.length > 0
						? discoveredChannels
						: [
								{
									channelNumber: 1,
									channelName: baseName,
									mainStreamPath: selectedPath,
									subStreamPath: subPath,
									codec,
									resolution,
									source: dev.onvifSupported ? ('onvif' as const) : ('rtsp_probe' as const),
								},
							];

				for (const ch of channelsToPersist) {
					const chNum = ch.channelNumber || 1;
					const chMainDisplayUrl = maskStreamUrl(
						`rtsp://${dev.ipAddress}:${rtspPort}${ch.mainStreamPath}`,
					);
					const chSubDisplayUrl = ch.subStreamPath
						? maskStreamUrl(`rtsp://${dev.ipAddress}:${rtspPort}${ch.subStreamPath}`)
						: undefined;

					const channelCameraName =
						channelsToPersist.length > 1
							? `${baseName} - ${ch.channelName || `CH${chNum}`}`
							: baseName;

					const chCodec = ch.codec || codec;
					const chResolution = ch.resolution || resolution;

					const monitoringEnabled =
						existingCam?.monitoringEnabled !== undefined && chNum === 1
							? existingCam.monitoringEnabled || testSucceeded
							: testSucceeded || dev.confidenceLevel === 'Confirmed Camera';

					const updatePayload: Record<string, any> = {
						deviceId: dev._id,
						deviceRole,
						channelNumber: chNum,
						cameraName: channelCameraName,
						ipAddress: dev.ipAddress,
						port: rtspPort,
						httpPort,
						macAddress: dev.macAddress || existingCam?.macAddress,
						manufacturer,
						modelName,
						firmwareVersion,
						protocol: dev.onvifSupported ? 'onvif' : 'rtsp',
						streamPath: ch.mainStreamPath,
						rtspDisplayUrl: chMainDisplayUrl,
						rtspUrlEncrypted: encryptSecret(chMainDisplayUrl),
						mainStreamUrlDisplay: chMainDisplayUrl,
						subStreamUrlDisplay: chSubDisplayUrl,
						onvifSupported: dev.onvifSupported,
						onvifEndpoint: dev.onvifEndpoint,
						rtspSupported: rtspReachable,
						detectedPorts: (dev.openServices || []).map((s) => s.port),
						streamProfiles:
							detectedProfiles.length > 0 && channelsToPersist.length === 1
								? detectedProfiles
								: [
										{
											name: 'Main Stream',
											token: `ch${chNum}_main`,
											streamRole: 'main',
											resolution: chResolution,
											encoding: chCodec,
											rtspPath: ch.mainStreamPath,
										},
										...(ch.subStreamPath
											? [
													{
														name: 'Sub Stream',
														token: `ch${chNum}_sub`,
														streamRole: 'sub' as const,
														rtspPath: ch.subStreamPath,
													},
												]
											: []),
									],
						resolution: chResolution,
						codec: chCodec,
						authState,
						diagnosticCode,
						securityAssessment: secAssessment,
						status: dev.status === 'online' || testSucceeded ? 'online' : 'offline',
						monitoringEnabled,
						discoveryMethod: existingCam?.discoveryMethod || 'auto',
						lastSeen: new Date(),
						lastTestResult: {
							success: testSucceeded,
							message: rtspTestMessage,
							latencyMs,
							codec: chCodec,
							resolution: chResolution,
							checkedAt: new Date(),
						},
						...(testSucceeded ? { lastSuccessfulConnection: new Date() } : {}),
					};

					if (chosenAuth?.username) {
						updatePayload.credentialsReference = {
							usernameEncrypted: encryptSecret(chosenAuth.username),
							passwordEncrypted: encryptSecret(chosenAuth.password || ''),
						};
						updatePayload.hasCredentials = true;
					}

					const query =
						chNum === 1
							? {
									ipAddress: dev.ipAddress,
									$or: [{ channelNumber: 1 }, { channelNumber: { $exists: false } }],
								}
							: { ipAddress: dev.ipAddress, channelNumber: chNum };

					const savedCam = await CctvCamera.findOneAndUpdate(
						query,
						{ $set: updatePayload },
						{ upsert: true, new: true },
					);

					// Pre-register into MediaMTX WebRTC Gateway automatically if stream succeeded
					if (testSucceeded && gatewayCaps.mediamtxAvailable && savedCam) {
						try {
							const authRtsp = chosenAuth?.username
								? buildAuthenticatedUrl(
										chMainDisplayUrl,
										chosenAuth.username,
										chosenAuth.password,
									)
								: chMainDisplayUrl;
							await ensureMediaMtxPath(
								String(savedCam._id),
								authRtsp,
								gatewayCaps.mediamtxApiUrl,
							);
						} catch {
							// Non-fatal; stream endpoint will re-provision on demand
						}
					}

					summary.push({
						ipAddress: dev.ipAddress,
						channelNumber: chNum,
						deviceRole,
						cameraName: channelCameraName,
						confidenceLevel: dev.confidenceLevel || 'Probable Camera',
						authState,
						diagnosticCode,
						monitoringEnabled,
						securitySeverity: secAssessment.overallSeverity,
					});
				}
			}),
		),
	);

	await recordNetworkAudit({
		action: 'autonomous_cctv_pipeline',
		actor: options?.actor,
		targetType: 'camera',
		summary: `DISCOVER MY CCTV NETWORK Pipeline: ${candidates.length} perangkat (${nvrDevicesDetected} NVR/DVR, ${nvrChannelsDiscovered} channel, ${autoConnectedCameras} auto-stream, ${authRequiredCameras} perlu kredensial, ${protocolUnavailableCameras} protokol tidak aktif)`,
		status: 'success',
	});

	const io = (globalThis as any).__io;
	if (io) {
		io.emit('network:autonomous-completed', {
			processedCandidates: candidates.length,
			nvrDevicesDetected,
			nvrChannelsDiscovered,
			autoConnectedCameras,
			authRequiredCameras,
			protocolUnavailableCameras,
		});
	}

	return {
		processedCandidates: candidates.length,
		nvrDevicesDetected,
		nvrChannelsDiscovered,
		autoConnectedCameras,
		authRequiredCameras,
		protocolUnavailableCameras,
		summary,
	};
}
