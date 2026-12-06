import crypto from 'node:crypto';
import CbtExamSession from '~/server/models/CbtExamSession';
import CbtPackage from '~/server/models/CbtPackage';
import { finalizeCbtSession } from '~/server/services/cbt/cbt-session.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const body = await readBody(event);
		const { packageId, smartRetryFromSessionId } = body || {};

		const userId = String(event.context.user?.id || event.context.user?._id || '');
		const userEmail = String(event.context.user?.email || 'peserta@ehealth.local');
		const userName = String(event.context.user?.name || userEmail);

		if (!userId) {
			return sendApiError(event, 401, 'unauthorized', 'Identitas peserta tidak valid');
		}

		// Smart Retry Mode: generate micro-practice from wrong/non-max questions
		if (smartRetryFromSessionId) {
			const prevSession = await CbtExamSession.findById(smartRetryFromSessionId).lean();
			if (!prevSession || prevSession.userId !== userId) {
				return sendApiError(event, 404, 'not_found', 'Sesi sebelumnya tidak ditemukan');
			}
			const weakIds = prevSession.scorecard?.weakQuestionIds || [];
			if (!weakIds.length) {
				return sendApiError(
					event,
					400,
					'no_weak_questions',
					'Selamat! Tidak ada soal salah atau poin TKP < 5 pada sesi tersebut.',
				);
			}

			const now = new Date();
			const durationSec = Math.max(300, weakIds.length * 90);
			const retrySession = await CbtExamSession.create({
				packageId: prevSession.packageId,
				packageTitle: `Smart Retry: ${prevSession.packageTitle}`,
				program: prevSession.program,
				timerMode: 'GLOBAL_POOL',
				userId,
				userEmail,
				userName,
				status: 'IN_PROGRESS',
				isSmartRetry: true,
				parentSessionId: prevSession._id,
				tabToken: crypto.randomUUID(),
				questionIds: weakIds,
				answers: {},
				startedAt: now,
				serverExpiresAt: new Date(now.getTime() + durationSec * 1000),
			});

			return sendSuccess(event, retrySession, 201);
		}

		if (!packageId) {
			return sendApiError(event, 400, 'bad_request', 'packageId wajib diisi');
		}

		const pkg = await CbtPackage.findById(packageId).lean();
		if (!pkg || !pkg.isPublished) {
			return sendApiError(event, 404, 'not_found', 'Paket ujian tidak ditemukan');
		}

		// Recover existing active session if browser refreshed or crashed before deadline
		const existingActive = await CbtExamSession.findOne({
			packageId: pkg._id,
			userId,
			status: 'IN_PROGRESS',
		});

		if (existingActive) {
			if (new Date(existingActive.serverExpiresAt).getTime() > Date.now()) {
				// Issue a fresh tabToken so active tab takes ownership cleanly
				existingActive.tabToken = crypto.randomUUID();
				await existingActive.save();
				return sendSuccess(event, existingActive, 200);
			}
			await finalizeCbtSession(String(existingActive._id), 'AUTO_SUBMITTED');
		}

		const now = new Date();
		const session = await CbtExamSession.create({
			packageId: pkg._id,
			packageTitle: pkg.title,
			program: pkg.program,
			timerMode: pkg.timerMode,
			userId,
			userEmail,
			userName,
			status: 'IN_PROGRESS',
			isSmartRetry: false,
			tabToken: crypto.randomUUID(),
			questionIds: pkg.questionIds,
			answers: {},
			startedAt: now,
			serverExpiresAt: new Date(now.getTime() + pkg.durationSeconds * 1000),
		});

		return sendSuccess(event, session, 201);
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memulai sesi ujian',
		);
	}
});
