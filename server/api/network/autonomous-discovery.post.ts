import NetworkInterface from '~/server/models/NetworkInterface';
import { startNetworkScanJob } from '~/server/services/network/network-discovery.service';
import { runAutonomousCctvPipeline } from '~/server/services/network/autonomous-pipeline.service';
import { detectHostNetworkInterfaces } from '~/server/services/network/network-interface.service';
import { detectFfprobeBinary, getStreamingGatewayCapabilities } from '~/server/services/network/rtsp-streaming-gateway.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

/**
 * Triggers autonomous end-to-end discovery & CCTV mirroring pipeline (`DISCOVER MY CCTV NETWORK`)
 * across approved subnets, prioritizing NVR/DVR channel enumeration, Vault auth, FFprobe inspection,
 * and MediaMTX WebRTC/HLS provisioning.
 */
export default defineEventHandler(async (event) => {
	try {
		const body = await readBody(event).catch(() => ({}));
		const command = String(body?.command || 'DISCOVER MY CCTV NETWORK');
		const mode = body?.mode || 'pipeline_and_scan'; // 'pipeline_only' | 'pipeline_and_scan'
		const targetSubnet = body?.subnet as string | undefined;

		const approvedIfaces = await NetworkInterface.find({
			isApproved: true,
			status: 'active',
			...(targetSubnet ? { subnet: targetSubnet } : {}),
		}).lean();

		const osIfaces = detectHostNetworkInterfaces();
		const unapprovedLocal = osIfaces.filter(
			(osi) =>
				osi.isPrivate &&
				!approvedIfaces.some((app) => app.subnet === osi.subnet),
		);

		const startedScans: any[] = [];
		if (mode === 'pipeline_and_scan') {
			const userId = event.context.user?._id || event.context.user?.id;
			for (const iface of approvedIfaces) {
				try {
					const scan = await startNetworkScanJob({
						subnet: iface.subnet,
						interfaceName: iface.name,
						createdBy: userId,
					});
					startedScans.push(scan);
				} catch {
					// If already running, skip starting duplicate scan
				}
			}
		}

		// Also run immediate autonomous CCTV/NVR pipeline over known candidates (vault auth, ONVIF/RTSP probe, FFprobe, assessment)
		const [pipelineResult, gatewayCapabilities, ffprobePath] = await Promise.all([
			runAutonomousCctvPipeline({
				targetSubnet,
				actor: event.context.user,
			}),
			getStreamingGatewayCapabilities(),
			detectFfprobeBinary(),
		]);

		return sendSuccess(event, {
			commandExecuted: command,
			startedScans,
			pipelineResult,
			gatewayCapabilities: {
				...gatewayCapabilities,
				ffprobeAvailable: Boolean(ffprobePath),
			},
			segmentationReport: {
				approvedReachableSubnets: approvedIfaces.map((a) => a.subnet),
				unapprovedDetectedSubnets: unapprovedLocal.map((u) => u.subnet),
			},
		});
	} catch (err: any) {
		console.error('[Autonomous Discovery Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menjalankan Autonomous Discovery Pipeline',
		);
	}
});
