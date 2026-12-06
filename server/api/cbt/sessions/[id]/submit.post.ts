import CbtExamSession from '~/server/models/CbtExamSession';
import { finalizeCbtSession } from '~/server/services/cbt/cbt-session.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const userId = String(event.context.user?.id || event.context.user?._id || '');
		const session = await CbtExamSession.findById(id).lean();

		if (!session || session.userId !== userId) {
			return sendApiError(event, 404, 'not_found', 'Sesi ujian tidak ditemukan');
		}

		const finalized = await finalizeCbtSession(String(session._id), 'COMPLETED');
		return sendSuccess(event, {
			sessionId: finalized._id,
			status: finalized.status,
			scorecard: finalized.scorecard,
		});
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menyelesaikan sesi ujian',
		);
	}
});
