import CbtIssueReport from '~/server/models/CbtIssueReport';
import CbtQuestion from '~/server/models/CbtQuestion';
import { ensureAdminForCbt } from '~/server/services/cbt/cbt-session.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		if (!ensureAdminForCbt(event)) return;
		const q = getQuery(event);
		const filter: Record<string, any> = {};
		if (q.subtest && q.subtest !== 'all') filter.subtest = String(q.subtest);
		if (q.status && q.status !== 'all') filter.status = String(q.status);
		const search = String(q.search || '').trim();
		if (search) {
			const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
			filter.$or = [
				{ stem: { $regex: escaped, $options: 'i' } },
				{ topic: { $regex: escaped, $options: 'i' } },
				{ sourceFileName: { $regex: escaped, $options: 'i' } },
			];
		}
		const page = Math.max(1, Number(q.page) || 1);
		const limit = Math.min(100, Math.max(1, Number(q.limit) || 50));

		const [questions, issues, total] = await Promise.all([
			CbtQuestion.find(filter)
				.sort({ createdAt: -1 })
				.skip((page - 1) * limit)
				.limit(limit)
				.lean(),
			CbtIssueReport.find().sort({ createdAt: -1 }).limit(50).lean(),
			CbtQuestion.countDocuments(filter),
		]);

		return sendSuccess(event, {
			questions,
			issues,
			pagination: { page, limit, total, pageCount: Math.ceil(total / limit) },
		});
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat Bank Soal CMS',
		);
	}
});
