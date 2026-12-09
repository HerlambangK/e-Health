import ObjectProfile from '~/server/models/ObjectProfile';
import { ensureDummyObjectsSeeded } from '~/server/data/droidcam-dummy-objects';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		await ensureDummyObjectsSeeded(false);
		const objects = await ObjectProfile.find().sort({ updatedAt: -1 }).lean();
		return sendSuccess(event, { objects });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat daftar model benda',
		);
	}
});
