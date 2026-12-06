import CbtPackage from '~/server/models/CbtPackage';
import CbtExamSession from '~/server/models/CbtExamSession';
import {
	ensureCbtBaselineSeeded,
	syncCbtArchivePackages,
} from '~/server/services/cbt/cbt-ingestion.service';
import { ensureCbt2026PracticeSetsSeeded } from '~/server/services/cbt/cbt-practice-seed.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		await ensureCbtBaselineSeeded();
		await ensureCbt2026PracticeSetsSeeded();
		await syncCbtArchivePackages();

		const userId = String(
			event.context.user?.id || event.context.user?._id || '',
		);
		const [packages, activeSessions] = await Promise.all([
			CbtPackage.find({ isPublished: true }).sort({ createdAt: 1 }).lean(),
			userId
				? CbtExamSession.find({ userId, status: 'IN_PROGRESS' })
						.select('packageId serverExpiresAt startedAt')
						.lean()
				: [],
		]);

		const activeByPkg = new Map(
			activeSessions.map((s) => [String(s.packageId), s]),
		);

		const items = packages.map((p) => ({
			...p,
			questionCount: p.questionIds?.length || 0,
			activeSession: activeByPkg.get(String(p._id)) || null,
		}));

		return sendSuccess(event, { packages: items });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat katalog paket CBT',
		);
	}
});
