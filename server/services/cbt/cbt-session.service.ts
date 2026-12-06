import CbtExamSession from '~/server/models/CbtExamSession';
import CbtPackage from '~/server/models/CbtPackage';
import CbtQuestion from '~/server/models/CbtQuestion';
import { computeSessionScorecard, SKD_PASSING_GRADES } from '~/server/utils/cbt-engine';
import { normalizeRole } from '~/utils/permissions';
import { sendApiError } from '~/server/utils/response';

export function ensureAdminForCbt(event: any): boolean {
	const role = normalizeRole(event.context.user?.role);
	if (role !== 'admin') {
		sendApiError(event, 403, 'forbidden', 'Hanya Admin/Tim Akademik yang diizinkan mengakses CMS CBT.');
		return false;
	}
	return true;
}

/**
 * Shared finalization logic used by both manual Submit and 3rd anti-cheat violation / deadline expiration.
 */
export async function finalizeCbtSession(
	sessionId: string,
	targetStatus: 'COMPLETED' | 'AUTO_SUBMITTED' = 'COMPLETED',
) {
	const session = await CbtExamSession.findById(sessionId);
	if (!session) throw new Error('Sesi ujian tidak ditemukan');

	if (session.status !== 'IN_PROGRESS') {
		return session;
	}

	const [pkg, questions] = await Promise.all([
		CbtPackage.findById(session.packageId).lean(),
		CbtQuestion.find({ _id: { $in: session.questionIds } }).lean(),
	]);

	// Preserve package question ordering
	const qMap = new Map(questions.map((q) => [String(q._id), q]));
	const orderedQuestions = session.questionIds
		.map((id) => qMap.get(String(id)))
		.filter((q): q is NonNullable<typeof q> => Boolean(q));

	const passingGrades = pkg?.passingGrades || SKD_PASSING_GRADES;
	const scorecard = computeSessionScorecard(
		orderedQuestions as any,
		(session.answers || {}) as any,
		passingGrades,
	);

	const now = new Date();
	const durationUsedSec = Math.max(
		1,
		Math.round((now.getTime() - new Date(session.startedAt).getTime()) / 1000),
	);

	session.status = targetStatus;
	session.submittedAt = now;
	session.durationUsedSec = durationUsedSec;
	session.scorecard = scorecard;
	await session.save();

	return session;
}
