import pLimit from 'p-limit';
import CctvCamera from '~/server/models/CctvCamera';
import { pingHost, probeTcpPort } from './ip-scanner.service';

export async function refreshAllCctvStatuses() {
	const cameras = await CctvCamera.find({ monitoringEnabled: true }).lean();
	if (cameras.length === 0) return [];

	const limit = pLimit(8);
	const io = (globalThis as any).__io;
	const updates: Array<{
		cameraId: string;
		status: string;
		rtspSupported?: boolean;
		latencyMs?: number;
	}> = [];

	await Promise.all(
		cameras.map((cam) =>
			limit(async () => {
				const targetPort =
					cam.protocol === 'http_mjpeg' || cam.protocol === 'hls'
						? cam.httpPort || 80
						: cam.port || 554;

				const start = Date.now();
				const streamPortAlive = await probeTcpPort(cam.ipAddress, targetPort, 1200);
				let alive = streamPortAlive;
				let latencyMs = streamPortAlive ? Date.now() - start : undefined;

				// Fallback: check detected SDK/HTTP ports (e.g. 8000 for Hikvision/EZVIZ) or ICMP ping
				if (!alive) {
					const fallbackPorts = (cam.detectedPorts || []).filter(
						(p) => p !== targetPort,
					);
					for (const fp of fallbackPorts) {
						if (await probeTcpPort(cam.ipAddress, fp, 700)) {
							alive = true;
							latencyMs = Date.now() - start;
							break;
						}
					}
					if (!alive) {
						const pingRes = await pingHost(cam.ipAddress, 600);
						if (pingRes.alive) {
							alive = true;
							latencyMs = pingRes.latencyMs;
						}
					}
				}

				const nextStatus = alive ? 'online' : 'offline';
				const rtspSupported =
					cam.protocol === 'rtsp' || cam.protocol === 'onvif'
						? streamPortAlive
						: cam.rtspSupported;

				await CctvCamera.updateOne(
					{ _id: cam._id },
					{
						$set: {
							status: nextStatus,
							rtspSupported,
							...(alive ? { lastSeen: new Date() } : {}),
						},
					},
				);

				updates.push({
					cameraId: String(cam._id),
					status: nextStatus,
					rtspSupported,
					latencyMs,
				});

				if (io) {
					io.emit('cctv:status-update', {
						cameraId: String(cam._id),
						ipAddress: cam.ipAddress,
						status: nextStatus,
						rtspSupported,
						latencyMs,
						checkedAt: new Date(),
					});
				}
			}),
		),
	);

	return updates;
}
