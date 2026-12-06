import CbtMaterial from '~/server/models/CbtMaterial';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const material = await CbtMaterial.findById(id).lean();
		if (!material) {
			return sendApiError(event, 404, 'not_found', 'Materi tidak ditemukan');
		}
		return sendSuccess(event, material);
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat detail materi',
		);
	}
});
