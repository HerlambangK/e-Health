import CctvCamera from '~/server/models/CctvCamera';
import NetworkDevice from '~/server/models/NetworkDevice';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const camera = await CctvCamera.findById(id).lean();
		if (!camera) {
			return sendApiError(event, 404, 'not_found', 'Kamera CCTV tidak ditemukan');
		}

		const networkDevice = camera.deviceId
			? await NetworkDevice.findById(camera.deviceId).lean()
			: await NetworkDevice.findOne({ ipAddress: camera.ipAddress }).lean();

		return sendSuccess(event, {
			camera,
			networkDevice: networkDevice || null,
		});
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat detail kamera CCTV',
		);
	}
});
