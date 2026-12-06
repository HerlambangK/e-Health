import NetworkDevice from '~/server/models/NetworkDevice';
import CctvCamera from '~/server/models/CctvCamera';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const device = await NetworkDevice.findById(id).lean();
		if (!device) {
			return sendApiError(
				event,
				404,
				'not_found',
				'Perangkat jaringan tidak ditemukan',
			);
		}

		const registeredCamera = await CctvCamera.findOne({
			$or: [{ deviceId: device._id }, { ipAddress: device.ipAddress }],
		}).lean();

		return sendSuccess(event, {
			device,
			registeredCamera,
		});
	} catch (err: any) {
		console.error('[Network Device Detail GET Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat detail perangkat',
		);
	}
});
