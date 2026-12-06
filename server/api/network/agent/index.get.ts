import NetworkAgent from '~/server/models/NetworkAgent';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const agents = await NetworkAgent.find()
			.sort({ createdAt: -1 })
			.lean();
		return sendSuccess(event, { agents });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat daftar LAN Agent',
		);
	}
});
