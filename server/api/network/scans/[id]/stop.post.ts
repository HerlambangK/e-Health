import { stopNetworkScanJob } from '~/server/services/network/network-discovery.service';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		if (!id) {
			return sendApiError(event, 400, 'bad_request', 'ID scan wajib diisi');
		}

		const stopped = await stopNetworkScanJob(id);
		if (!stopped) {
			return sendApiError(
				event,
				404,
				'not_found',
				'Sesi scan jaringan tidak ditemukan',
			);
		}

		await recordNetworkAudit({
			action: 'scan_stop',
			event,
			targetType: 'scan',
			targetId: id,
			summary: `Menghentikan pemindaian subnet ${stopped.subnet}`,
			status: 'success',
		});

		return sendSuccess(event, stopped);
	} catch (err: any) {
		console.error('[Network Scan Stop Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menghentikan network scan',
		);
	}
});
