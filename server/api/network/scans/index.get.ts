import NetworkScan from '~/server/models/NetworkScan';
import { isScanJobRunning } from '~/server/services/network/network-discovery.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const scans = await NetworkScan.find()
			.sort({ startedAt: -1 })
			.limit(20)
			.lean();

		const enriched = scans.map((s) => ({
			...s,
			isActivelyRunningInMemory: isScanJobRunning(String(s._id)),
		}));

		const activeScan =
			enriched.find((s) => s.scanStatus === 'running') || null;

		return sendSuccess(event, {
			activeScan,
			scans: enriched,
		});
	} catch (err: any) {
		console.error('[Network Scans List Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat riwayat scan jaringan',
		);
	}
});
