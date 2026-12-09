import ObjectProfile from '~/server/models/ObjectProfile';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const deleted = await ObjectProfile.findByIdAndDelete(id);
		if (!deleted) {
			return sendApiError(event, 404, 'not_found', 'Profil benda tidak ditemukan');
		}
		return sendSuccess(event, { deletedId: id });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menghapus profil benda',
		);
	}
});
