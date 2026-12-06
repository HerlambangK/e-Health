import CbtPackage from '~/server/models/CbtPackage';
import { ensureAdminForCbt } from '~/server/services/cbt/cbt-session.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		if (!ensureAdminForCbt(event)) return;
		const body = await readBody(event);
		const { title, code, program, description, timerMode, durationSeconds, questionIds, passingGrades } =
			body || {};

		if (!title || !code || !Array.isArray(questionIds) || questionIds.length === 0) {
			return sendApiError(
				event,
				400,
				'bad_request',
				'Judul, kode paket, dan minimal 1 soal wajib diisi',
			);
		}

		const created = await CbtPackage.create({
			title: String(title).trim(),
			code: String(code).trim().toUpperCase(),
			program: program || 'SKD CPNS',
			description: description || '',
			timerMode: timerMode || 'GLOBAL_POOL',
			durationSeconds: Number(durationSeconds) || 6000,
			questionIds,
			passingGrades: passingGrades || { TWK: 65, TIU: 80, TKP: 166 },
			isPublished: true,
		});

		return sendSuccess(event, created, 201);
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal membuat paket tryout CBT',
		);
	}
});
