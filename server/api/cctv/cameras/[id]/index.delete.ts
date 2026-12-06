import CctvCamera from '~/server/models/CctvCamera';
import { stopCameraStreamProcess } from '~/server/services/network/rtsp-streaming-gateway.service';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		if (id) stopCameraStreamProcess(id);

		const deleted = await CctvCamera.findByIdAndDelete(id).lean();
		if (!deleted) {
			return sendApiError(event, 404, 'not_found', 'Kamera CCTV tidak ditemukan');
		}

		await recordNetworkAudit({
			action: 'camera_delete',
			event,
			targetType: 'camera',
			targetId: String(deleted._id),
			targetIp: deleted.ipAddress,
			summary: `Menghapus kamera CCTV "${deleted.cameraName}" (${deleted.ipAddress})`,
			status: 'success',
		});

		return sendSuccess(event, { deletedId: id });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menghapus kamera CCTV',
		);
	}
});
