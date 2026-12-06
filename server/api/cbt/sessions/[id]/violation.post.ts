import CbtExamSession from '~/server/models/CbtExamSession';
import CbtPackage from '~/server/models/CbtPackage';
import { finalizeCbtSession } from '~/server/services/cbt/cbt-session.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const userId = String(event.context.user?.id || event.context.user?._id || '');
		const body = await readBody(event).catch(() => ({}));
		const reason = String(body?.reason || 'window_blur_tab_switch');

		const session = await CbtExamSession.findById(id);
		if (!session || session.userId !== userId) {
			return sendApiError(event, 404, 'not_found', 'Sesi ujian tidak ditemukan');
		}
		if (session.status !== 'IN_PROGRESS') {
			return sendSuccess(event, {
				violations: session.antiCheatViolations,
				autoSubmitted: true,
			});
		}

		const pkg = await CbtPackage.findById(session.packageId).lean();
		const maxViolations = pkg?.antiCheatMaxViolations || 3;

		session.antiCheatViolations = (session.antiCheatViolations || 0) + 1;
		session.violationLogs.push({ reason, at: new Date() });
		await session.save();

		let autoSubmitted = false;
		if (session.antiCheatViolations >= maxViolations) {
			await finalizeCbtSession(String(session._id), 'AUTO_SUBMITTED');
			autoSubmitted = true;
		}

		return sendSuccess(event, {
			violations: session.antiCheatViolations,
			maxViolations,
			autoSubmitted,
		});
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal mencatat log pelanggaran anti-cheat',
		);
	}
});
