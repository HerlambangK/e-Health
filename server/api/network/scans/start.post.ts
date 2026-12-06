import { startNetworkScanJob } from '~/server/services/network/network-discovery.service';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const body = await readBody(event);
		const { subnet, interfaceName } = body || {};

		if (!subnet) {
			return sendApiError(event, 400, 'bad_request', 'Subnet CIDR wajib dipilih');
		}

		const userId = event.context.user?._id || event.context.user?.id;

		try {
			const scan = await startNetworkScanJob({
				subnet,
				interfaceName,
				createdBy: userId,
			});

			await recordNetworkAudit({
				action: 'scan_start',
				event,
				targetType: 'scan',
				targetId: String(scan._id),
				summary: `Memulai pemindaian jaringan pada subnet disetujui ${scan.subnet}`,
				status: 'success',
				metadata: { subnet: scan.subnet, totalHosts: scan.totalHosts },
			});

			return sendSuccess(event, scan, 202);
		} catch (scanErr: any) {
			await recordNetworkAudit({
				action: 'scan_start',
				event,
				targetType: 'scan',
				summary: `Pemindaian ditolak untuk subnet ${subnet}: ${scanErr.message}`,
				status: 'denied',
			});
			return sendApiError(event, 400, 'scan_rejected', scanErr.message);
		}
	} catch (err: any) {
		console.error('[Network Scan Start Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memulai network scan',
		);
	}
});
