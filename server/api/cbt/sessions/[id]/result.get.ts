import CbtExamSession from '~/server/models/CbtExamSession';
import CbtMaterial from '~/server/models/CbtMaterial';
import CbtQuestion from '~/server/models/CbtQuestion';
import {
	compareBknRankings,
	evaluateQuestionAnswer,
	sanitizeQuestionsForClient,
} from '~/server/utils/cbt-engine';
import { finalizeCbtSession } from '~/server/services/cbt/cbt-session.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const userId = String(event.context.user?.id || event.context.user?._id || '');
		let session = await CbtExamSession.findById(id).lean();

		if (!session || session.userId !== userId) {
			return sendApiError(event, 404, 'not_found', 'Hasil sesi ujian tidak ditemukan');
		}

		if (session.status === 'IN_PROGRESS') {
			const finalized = await finalizeCbtSession(String(session._id), 'COMPLETED');
			session = finalized.toObject();
		}

		const rawQuestions = await CbtQuestion.find({
			_id: { $in: session.questionIds },
		}).lean();

		const materialIds = rawQuestions
			.map((q) => q.materialId)
			.filter((m): m is NonNullable<typeof m> => Boolean(m));

		const materials = materialIds.length
			? await CbtMaterial.find({ _id: { $in: materialIds } })
					.select('title category topic docType fileName contentSummary keyPoints')
					.lean()
			: [];
		const materialMap = new Map(materials.map((m) => [String(m._id), m]));

		const qMap = new Map(rawQuestions.map((q) => [String(q._id), q]));
		const ordered = session.questionIds
			.map((qId) => qMap.get(String(qId)))
			.filter((q): q is NonNullable<typeof q> => Boolean(q));

		// Session is COMPLETED -> full explanations, answer keys, TKP weights unlocked
		const unlockedQuestions = sanitizeQuestionsForClient(ordered as any, session.status);
		const answersMap = (session.answers || {}) as Record<string, any>;

		const detailedReview = unlockedQuestions.map((q, idx) => {
			const qId = String(q._id);
			const ans = answersMap[qId];
			const evalScore = evaluateQuestionAnswer(ordered[idx] as any, ans);
			return {
				...q,
				questionNumber: idx + 1,
				userAnswer: ans || null,
				earnedScore: evalScore.earnedScore,
				maxScore: evalScore.maxScore,
				isMaximal: evalScore.isMaximal,
				isAnswered: evalScore.isAnswered,
				kraepelinMetrics: evalScore.kraepelinMetrics,
				linkedMaterial: q.materialId ? materialMap.get(String(q.materialId)) || null : null,
			};
		});

		// Real-time BKN Tie-Breaker Leaderboard for the same package
		const peerSessions = await CbtExamSession.find({
			packageId: session.packageId,
			status: { $in: ['COMPLETED', 'AUTO_SUBMITTED'] },
			isSmartRetry: false,
		})
			.select('userName userEmail scorecard submittedAt durationUsedSec')
			.lean();

		const rankedLeaderboard = peerSessions
			.map((p) => ({
				sessionId: String(p._id),
				userName: p.userName,
				totalScore: p.scorecard?.totalScore || 0,
				tkpScore: p.scorecard?.tkpScore || 0,
				tiuScore: p.scorecard?.tiuScore || 0,
				twkScore: p.scorecard?.twkScore || 0,
				passedPassingGrade: Boolean(p.scorecard?.passedPassingGrade),
				submittedAt: p.submittedAt || new Date(),
			}))
			.sort(compareBknRankings);

		const myRankIdx = rankedLeaderboard.findIndex(
			(r) => r.sessionId === String(session._id),
		);

		return sendSuccess(event, {
			session: {
				_id: session._id,
				packageTitle: session.packageTitle,
				program: session.program,
				status: session.status,
				isSmartRetry: session.isSmartRetry,
				startedAt: session.startedAt,
				submittedAt: session.submittedAt,
				durationUsedSec: session.durationUsedSec,
				antiCheatViolations: session.antiCheatViolations || 0,
			},
			scorecard: session.scorecard,
			ranking: {
				myRank: myRankIdx >= 0 ? myRankIdx + 1 : null,
				totalParticipants: rankedLeaderboard.length,
				leaderboard: rankedLeaderboard.slice(0, 20),
			},
			items: detailedReview,
		});
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat pembahasan & analitik skor',
		);
	}
});
