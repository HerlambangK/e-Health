import NetworkAgent from '~/server/models/NetworkAgent';
import NetworkScan from '~/server/models/NetworkScan';
import NetworkDevice from '~/server/models/NetworkDevice';
import NetworkInterface from '~/server/models/NetworkInterface';
import {
	hashAgentToken,
	isIpInCidr,
	isPrivateLanIp,
} from '~/server/utils/network-security';
import { lookupOuiVendor, normalizeMacAddress } from '~/server/utils/oui-vendor';
import { assessDeviceSecurity } from '~/server/services/network/security-assessment.service';
import { runAutonomousCctvPipeline } from '~/server/services/network/autonomous-pipeline.service';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const token = event.node.req.headers['x-network-agent-token'];
		if (!token || typeof token !== 'string') {
			return sendApiError(
				event,
				401,
				'unauthorized',
				'Header x-network-agent-token wajib disertakan',
			);
		}

		const tokenHash = hashAgentToken(token.trim());
		const agent = await NetworkAgent.findOne({ tokenHash, isActive: true }).select(
			'+tokenHash',
		);
		if (!agent) {
			return sendApiError(
				event,
				401,
				'unauthorized',
				'Token LAN Agent tidak valid atau telah dicabut',
			);
		}

		const body = await readBody(event);
		const { subnet, hostIp, devices } = body || {};

		if (!subnet || !Array.isArray(devices)) {
			return sendApiError(
				event,
				400,
				'bad_request',
				'Payload agent wajib berisi subnet dan array devices',
			);
		}

		// Verify subnet is approved either on the agent or globally in NetworkInterface
		const approvedIface = await NetworkInterface.findOne({
			subnet,
			isApproved: true,
			status: 'active',
		}).lean();

		if (
			!approvedIface &&
			!agent.approvedSubnets.includes(subnet)
		) {
			return sendApiError(
				event,
				403,
				'forbidden',
				`Subnet ${subnet} belum disetujui admin untuk pelaporan agent`,
			);
		}

		const now = new Date();
		const bulkOps: any[] = [];
		const reportedIps: string[] = [];
		let cctvDetected = 0;

		for (const item of devices) {
			if (!item?.ipAddress || !isPrivateLanIp(item.ipAddress)) continue;
			if (!isIpInCidr(item.ipAddress, subnet)) continue;

			const mac = normalizeMacAddress(item.macAddress);
			const oui = lookupOuiVendor(mac);
			const deviceType = item.deviceType || (oui.likelyCamera ? 'cctv' : 'unknown');
			if (deviceType === 'cctv') cctvDetected++;
			const openServices = Array.isArray(item.openServices) ? item.openServices : [];
			const cctvScore = Number(item.cctvScore || (deviceType === 'cctv' ? 60 : 0));
			const confidenceLevel =
				item.confidenceLevel ||
				(deviceType === 'cctv'
					? cctvScore >= 75 || item.onvifSupported || item.sadpVerified
						? 'Confirmed Camera'
						: 'Probable Camera'
					: cctvScore >= 20
						? 'Possible Camera'
						: 'Unknown Device');
			const secAssessment = assessDeviceSecurity({
				deviceType,
				ipAddress: item.ipAddress,
				openServices,
				rtspSupported: Boolean(item.rtspSupported),
				onvifSupported: Boolean(item.onvifSupported),
				firmwareVersion: item.firmwareVersion,
				manufacturer: item.manufacturer || oui.vendor,
			});

			reportedIps.push(item.ipAddress);
			bulkOps.push({
				updateOne: {
					filter: { ipAddress: item.ipAddress },
					update: {
						$set: {
							ipAddress: item.ipAddress,
							macAddress: mac || undefined,
							hostname: item.hostname || item.modelName || undefined,
							vendor: item.vendor || oui.vendor || 'Unknown',
							deviceType,
							confidenceLevel,
							status: 'online',
							subnet,
							openServices,
							latencyMs: item.latencyMs,
							cctvScore,
							cctvIndicators: Array.isArray(item.cctvIndicators)
								? item.cctvIndicators
								: [],
							onvifSupported: Boolean(item.onvifSupported),
							onvifEndpoint: item.onvifEndpoint,
							rtspSupported: Boolean(item.rtspSupported),
							manufacturer: item.manufacturer || oui.vendor,
							modelName: item.modelName,
							firmwareVersion: item.firmwareVersion,
							securityAssessment: secAssessment,
							lastSeen: now,
						},
					},
					upsert: true,
				},
			});
		}

		if (bulkOps.length > 0) {
			await NetworkDevice.bulkWrite(bulkOps);
		}

		// Automatically trigger autonomous camera identification/assessment for agent-discovered devices
		await runAutonomousCctvPipeline({ targetSubnet: subnet });

		const scan = await NetworkScan.create({
			subnet,
			interfaceName: `LAN Agent: ${agent.name}`,
			scanStatus: 'completed',
			progress: 100,
			scannedHosts: reportedIps.length,
			totalHosts: reportedIps.length,
			startedAt: now,
			completedAt: now,
			totalDevices: reportedIps.length,
			onlineDevices: reportedIps.length,
			cctvDetected,
			source: 'agent',
			agentId: agent.agentId,
		});

		agent.status = 'online';
		agent.lastSeen = now;
		if (hostIp) agent.hostIp = hostIp;
		await agent.save();

		await recordNetworkAudit({
			action: 'scan_agent_ingest',
			event,
			targetType: 'agent',
			targetId: agent.agentId,
			summary: `LAN Agent "${agent.name}" melaporkan ${reportedIps.length} perangkat (${cctvDetected} CCTV) pada subnet ${subnet}`,
			status: 'success',
		});

		const io = (globalThis as any).__io;
		if (io) {
			io.emit('network:scan-completed', {
				scanId: String(scan._id),
				subnet,
				source: 'agent',
				totalDevices: reportedIps.length,
				cctvDetected,
			});
		}

		return sendSuccess(event, {
			scanId: scan._id,
			ingestedDevices: reportedIps.length,
			cctvDetected,
		});
	} catch (err: any) {
		console.error('[Network Agent Report Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memproses laporan LAN Agent',
		);
	}
});
