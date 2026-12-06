import CbtExamSession from '~/server/models/CbtExamSession';
import {
	isWithinServerDeadline,
	shouldAcceptRevision,
} from '~/server/utils/cbt-engine';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const userId = String(event.context.user?.id || event.context.user?._id || '');
		const body = await readBody(event);
		const {
			questionId,
			selectedOptionId,
			isDoubtful,
			revisionId,
			kraepelinInputs,
			drawingDataUrl,
			currentQuestionIndex,
		} = body || {};

		if (!questionId || revisionId === undefined) {
			return sendApiError(
				event,
				400,
				'bad_request',
				'questionId dan revisionId wajib dikirim',
			);
		}

		const session = await CbtExamSession.findById(id);
		if (!session || session.userId !== userId) {
			return sendApiError(event, 404, 'not_found', 'Sesi ujian tidak ditemukan');
		}
		if (session.status !== 'IN_PROGRESS') {
			return sendApiError(event, 409, 'session_closed', 'Sesi ujian sudah berakhir');
		}
		if (!isWithinServerDeadline(session.serverExpiresAt)) {
			return sendApiError(
				event,
				409,
				'deadline_exceeded',
				'Melewati batas waktu server (+5 detik grace buffer)',
			);
		}

		const existingAnswers = (session.answers || {}) as Record<string, any>;
		const currentAns = existingAnswers[String(questionId)];
		const storedRev = currentAns?.revisionId || 0;

		// Out-of-order auto-save protection
		if (!shouldAcceptRevision(Number(revisionId), storedRev)) {
			return sendSuccess(event, {
				accepted: false,
				reason: 'stale_revision',
				storedRevisionId: storedRev,
			});
		}

		const payload = {
			selectedOptionId: selectedOptionId || undefined,
			isDoubtful: Boolean(isDoubtful),
			revisionId: Number(revisionId),
			kraepelinInputs: Array.isArray(kraepelinInputs) ? kraepelinInputs : undefined,
			drawingDataUrl: typeof drawingDataUrl === 'string' ? drawingDataUrl : undefined,
			updatedAt: new Date(),
		};

		const setUpdate: Record<string, any> = {
			[`answers.${String(questionId)}`]: payload,
		};
		if (typeof currentQuestionIndex === 'number') {
			setUpdate.currentQuestionIndex = currentQuestionIndex;
		}

		await CbtExamSession.updateOne(
			{ _id: session._id, status: 'IN_PROGRESS' },
			{ $set: setUpdate },
		);

		return sendSuccess(event, {
			accepted: true,
			revisionId: payload.revisionId,
		});
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menyimpan jawaban',
		);
	}
});
