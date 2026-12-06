import CbtMaterial from '~/server/models/CbtMaterial';
import { ensureCbtBaselineSeeded } from '~/server/services/cbt/cbt-ingestion.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		await ensureCbtBaselineSeeded();
		const q = getQuery(event);
		const filter: Record<string, any> = { isPublished: true };
		if (q.category && q.category !== 'all') {
			filter.category = String(q.category);
		}
		if (q.search) {
			const regex = new RegExp(String(q.search), 'i');
			filter.$or = [{ title: regex }, { topic: regex }, { fileName: regex }];
		}
		const materials = await CbtMaterial.find(filter)
			.sort({ category: 1, title: 1 })
			.lean();
		return sendSuccess(event, { materials });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat Pustaka Materi',
		);
	}
});
