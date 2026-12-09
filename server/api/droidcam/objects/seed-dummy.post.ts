import { ensureDummyObjectsSeeded } from '~/server/data/droidcam-dummy-objects';
import { sendApiError, sendSuccess } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const count = await ensureDummyObjectsSeeded(true);
		return sendSuccess(event, { seededCount: count });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat contoh benda dummy',
		);
	}
});
