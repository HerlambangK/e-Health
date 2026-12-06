import CbtExamSession from '~/server/models/CbtExamSession';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const userId = String(event.context.user?.id || event.context.user?._id || '');
		const sessions = await CbtExamSession.find({ userId })
			.sort({ createdAt: -1 })
			.limit(30)
			.select(
				'packageId packageTitle program timerMode status isSmartRetry startedAt submittedAt durationUsedSec scorecard',
			)
			.lean();

		return sendSuccess(event, { sessions });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat riwayat ujian CBT',
		);
	}
});
