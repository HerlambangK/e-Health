import FaceProfile from '~/server/models/FaceProfile';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const profiles = await FaceProfile.find()
			.sort({ updatedAt: -1 })
			.lean();
		return sendSuccess(event, { profiles });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat daftar model wajah',
		);
	}
});
