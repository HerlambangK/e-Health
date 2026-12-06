import CbtExamSession from '~/server/models/CbtExamSession';
import CbtPackage from '~/server/models/CbtPackage';
import CbtQuestion from '~/server/models/CbtQuestion';
import { sanitizeQuestionsForClient } from '~/server/utils/cbt-engine';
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

		// Auto-finalize if server deadline already elapsed past grace buffer
		if (
			session.status === 'IN_PROGRESS' &&
			Date.now() > new Date(session.serverExpiresAt).getTime() + 5000
		) {
			await finalizeCbtSession(String(session._id), 'AUTO_SUBMITTED');
			return sendApiError(
				event,
				409,
				'session_expired',
				'Waktu ujian telah berakhir dan sesi diselesaikan otomatis.',
			);
		}

		const [pkg, rawQuestions] = await Promise.all([
			CbtPackage.findById(session.packageId).lean(),
			CbtQuestion.find({ _id: { $in: session.questionIds } }).lean(),
		]);

		const qMap = new Map(rawQuestions.map((q) => [String(q._id), q]));
		const ordered = session.questionIds
			.map((qId) => qMap.get(String(qId)))
			.filter((q): q is NonNullable<typeof q> => Boolean(q));

		// Strict DTO sanitization while IN_PROGRESS
		const sanitizedQuestions = sanitizeQuestionsForClient(ordered as any, session.status);

		return sendSuccess(event, {
			session: {
				_id: session._id,
				packageId: session.packageId,
				packageTitle: session.packageTitle,
				program: session.program,
				timerMode: session.timerMode,
				intervalSeconds: pkg?.intervalSeconds || 20,
				antiCheatMaxViolations: pkg?.antiCheatMaxViolations || 3,
				status: session.status,
				isSmartRetry: session.isSmartRetry,
				tabToken: session.tabToken,
				answers: session.answers || {},
				currentQuestionIndex: session.currentQuestionIndex || 0,
				antiCheatViolations: session.antiCheatViolations || 0,
				startedAt: session.startedAt,
				serverExpiresAt: session.serverExpiresAt,
				serverNow: new Date().toISOString(),
			},
			questions: sanitizedQuestions,
		});
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat soal sesi ujian',
		);
	}
});
