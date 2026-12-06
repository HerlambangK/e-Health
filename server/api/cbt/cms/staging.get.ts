import CbtStagingDocument from '~/server/models/CbtStagingDocument';
import { ensureAdminForCbt } from '~/server/services/cbt/cbt-session.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		if (!ensureAdminForCbt(event)) return;
		const docs = await CbtStagingDocument.find()
			.sort({ isDuplicate: 1, classification: 1, fileName: 1 })
			.lean();
		return sendSuccess(event, { documents: docs });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat staging dokumen PDF',
		);
	}
});
