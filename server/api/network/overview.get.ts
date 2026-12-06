import NetworkDevice from '~/server/models/NetworkDevice';
import NetworkScan from '~/server/models/NetworkScan';
import NetworkInterface from '~/server/models/NetworkInterface';
import CctvCamera from '~/server/models/CctvCamera';
import NetworkAuditLog from '~/server/models/NetworkAuditLog';
import { detectHostNetworkInterfaces } from '~/server/services/network/network-interface.service';
import { getStreamingGatewayCapabilities } from '~/server/services/network/rtsp-streaming-gateway.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const [
			totalDevices,
			onlineDevices,
			offlineDevices,
			totalCctv,
			cctvOnline,
			cctvOffline,
			approvedSubnetsList,
			lastScan,
			recentScans,
			deviceTypeAgg,
			vendorAgg,
			confidenceAgg,
			riskAgg,
			recentAudits,
			gatewayCapabilities,
		] = await Promise.all([
			NetworkDevice.countDocuments(),
			NetworkDevice.countDocuments({ status: 'online' }),
			NetworkDevice.countDocuments({ status: 'offline' }),
			CctvCamera.countDocuments(),
			CctvCamera.countDocuments({ status: 'online' }),
			CctvCamera.countDocuments({ status: 'offline' }),
			NetworkInterface.find({ isApproved: true, status: 'active' }).lean(),
			NetworkScan.findOne().sort({ startedAt: -1 }).lean(),
			NetworkScan.find().sort({ startedAt: -1 }).limit(5).lean(),
			NetworkDevice.aggregate([
				{ $group: { _id: '$deviceType', count: { $sum: 1 } } },
				{ $sort: { count: -1 } },
			]),
			NetworkDevice.aggregate([
				{ $group: { _id: '$vendor', count: { $sum: 1 } } },
				{ $sort: { count: -1 } },
				{ $limit: 8 },
			]),
			NetworkDevice.aggregate([
				{ $group: { _id: '$confidenceLevel', count: { $sum: 1 } } },
			]),
			NetworkDevice.aggregate([
				{
					$group: {
						_id: '$securityAssessment.overallSeverity',
						count: { $sum: 1 },
					},
				},
			]),
			NetworkAuditLog.find().sort({ createdAt: -1 }).limit(10).lean(),
			getStreamingGatewayCapabilities(),
		]);

		const cctvIdentifiedOnNetwork = await NetworkDevice.countDocuments({
			deviceType: 'cctv',
		});

		const osInterfaces = detectHostNetworkInterfaces().filter((i) => i.isPrivate);
		const approvedSet = new Set(approvedSubnetsList.map((a) => a.subnet));
		const unapprovedLocalSubnets = osInterfaces
			.filter((o) => !approvedSet.has(o.subnet))
			.map((o) => o.subnet);

		const riskBreakdown: Record<string, number> = {
			Critical: 0,
			High: 0,
			Medium: 0,
			Low: 0,
			Informational: 0,
		};
		for (const r of riskAgg) {
			if (r._id && riskBreakdown[r._id] !== undefined) {
				riskBreakdown[r._id] = r.count;
			}
		}

		const confidenceBreakdown: Record<string, number> = {};
		for (const c of confidenceAgg) {
			confidenceBreakdown[c._id || 'Unknown Device'] = c.count;
		}

		return sendSuccess(event, {
			summary: {
				totalDevices,
				onlineDevices,
				offlineDevices,
				uniqueIpCount: totalDevices,
				cctvIdentifiedOnNetwork,
				totalCctvRegistered: totalCctv,
				cctvOnline,
				cctvOffline,
				approvedSubnets: approvedSubnetsList.length,
				lastScanAt: lastScan?.completedAt || lastScan?.startedAt || null,
				lastScanStatus: lastScan?.scanStatus || null,
				lastScanSubnet: lastScan?.subnet || null,
			},
			securitySummary: {
				riskBreakdown,
				confidenceBreakdown,
			},
			segmentationReport: {
				reachableApprovedSubnets: approvedSubnetsList.map((a) => a.subnet),
				unapprovedDetectedSubnets: unapprovedLocalSubnets,
			},
			charts: {
				byDeviceType: deviceTypeAgg.map((d: any) => ({
					type: d._id || 'unknown',
					count: d.count,
				})),
				byVendor: vendorAgg.map((v: any) => ({
					vendor: v._id || 'Unknown',
					count: v.count,
				})),
			},
			recentScans,
			recentAudits,
			gatewayCapabilities,
		});
	} catch (err: any) {
		console.error('[Network Overview Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat ringkasan jaringan',
		);
	}
});
