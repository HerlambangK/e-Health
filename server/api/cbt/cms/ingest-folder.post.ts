import { ingestSoalCpnsFolder } from '~/server/services/cbt/cbt-ingestion.service';
import { ensureAdminForCbt } from '~/server/services/cbt/cbt-session.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		if (!ensureAdminForCbt(event)) return;
		const summary = await ingestSoalCpnsFolder();
		return sendSuccess(event, summary);
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menjalankan pipeline ingesti PDF Soal CPNS',
		);
	}
});
