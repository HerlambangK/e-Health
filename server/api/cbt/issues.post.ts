import CbtIssueReport from '~/server/models/CbtIssueReport';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const body = await readBody(event);
		const { questionId, sessionId, category, notes } = body || {};

		if (!questionId || !category || !notes?.trim()) {
			return sendApiError(
				event,
				400,
				'bad_request',
				'ID Soal, kategori laporan, dan catatan wajib diisi',
			);
		}

		const report = await CbtIssueReport.create({
			questionId,
			sessionId: sessionId || undefined,
			reportedByEmail: event.context.user?.email || 'participant',
			category,
			notes: notes.trim(),
			status: 'OPEN',
		});

		return sendSuccess(event, report, 201);
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal mengirim laporan soal',
		);
	}
});
