import { runAndPersistCameraTest } from '~/server/services/network/camera-connection.service';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		if (!id) {
			return sendApiError(event, 400, 'bad_request', 'ID kamera wajib diisi');
		}

		const result = await runAndPersistCameraTest(id);

		await recordNetworkAudit({
			action: 'camera_test',
			event,
			targetType: 'camera',
			targetId: id,
			summary: `Uji koneksi kamera ${id}: ${result.success ? 'BERHASIL' : 'GAGAL'} — ${result.message}`,
			status: result.success ? 'success' : 'failed',
		});

		return sendSuccess(event, result);
	} catch (err: any) {
		console.error('[CCTV Test Connection Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menguji koneksi kamera',
		);
	}
});
