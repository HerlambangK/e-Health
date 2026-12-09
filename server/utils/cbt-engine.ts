export type QuestionType =
	| 'MCQ_SINGLE'
	| 'MCQ_WEIGHTED'
	| 'PASSAGE_GROUP'
	| 'KRAEPELIN_COLUMN'
	| 'DRAWING_CANVAS';

export type TimerMode =
	| 'GLOBAL_POOL'
	| 'SECTION_LOCKED'
	| 'RAPID_INTERVAL'
	| 'FIXED_DURATION';

export type SubtestCategory =
	| 'TWK'
	| 'TIU'
	| 'TKP'
	| 'ENGLISH'
	| 'PSIKOTES'
	| 'BIDANG';

export const SKD_PASSING_GRADES = {
	TWK: 65,
	TIU: 80,
	TKP: 166,
} as const;

export interface CbtQuestionOption {
	id: string; // 'A'..'E'
	text: string;
	svg?: string;
}

export interface CbtQuestionLike {
	_id?: any;
	subtest: SubtestCategory | string;
	topic: string;
	questionType: QuestionType;
	passageText?: string;
	stem: string;
	stemSvg?: string;
	options?: CbtQuestionOption[];
	correctOptionId?: string;
	optionWeights?: Record<string, number>;
	optionRationale?: Record<string, string>;
	kraepelinColumns?: Array<{
		columnIndex: number;
		digits: number[];
		expectedUnits: number[];
	}>;
	drawingStimulusConfig?: {
		preset: 'wartegg_8' | 'tree_person' | 'free_sketch';
		boxes?: Array<{ id: number; promptHint: string; seedType: string }>;
	};
	explanationBlocks?: {
		mainExplanation?: string;
		distractorNote?: string;
		quickTrick?: string;
		referenceLabel?: string;
	};
	materialId?: any;
	difficulty?: 'EASY' | 'MEDIUM' | 'HARD';
	pointsCorrect?: number;
	pointsWrong?: number;
}

export interface CbtAnswerRecord {
	selectedOptionId?: string;
	isDoubtful?: boolean;
	revisionId: number;
	kraepelinInputs?: number[][]; // columnIndex -> row unit digits
	drawingDataUrl?: string;
	updatedAt?: string | Date;
}

/**
 * Strips sensitive answer keys & explanations when session is still IN_PROGRESS
 * so network payloads never leak answers to client devtools.
 */
export function sanitizeQuestionsForClient<T extends CbtQuestionLike>(
	questions: T[],
	sessionStatus: string,
): Array<Record<string, any>> {
	const hideSecrets = sessionStatus === 'IN_PROGRESS';
	return questions.map((q) => {
		const obj: Record<string, any> = {
			_id: q._id ? String(q._id) : undefined,
			subtest: q.subtest,
			topic: q.topic,
			questionType: q.questionType,
			passageText: q.passageText,
			stem: q.stem,
			stemSvg: q.stemSvg,
			options: q.options || [],
			drawingStimulusConfig: q.drawingStimulusConfig,
			difficulty: q.difficulty || 'MEDIUM',
			materialId: q.materialId ? String(q.materialId) : undefined,
			// Strip expectedUnits during active Kraepelin test so user can't inspect answers
			kraepelinColumns: q.kraepelinColumns?.map((col) => ({
				columnIndex: col.columnIndex,
				digits: col.digits,
				...(hideSecrets ? {} : { expectedUnits: col.expectedUnits }),
			})),
		};

		if (!hideSecrets) {
			obj.correctOptionId = q.correctOptionId;
			obj.optionWeights = q.optionWeights;
			obj.optionRationale = q.optionRationale;
			obj.explanationBlocks = q.explanationBlocks;
		}
		return obj;
	});
}

/**
 * Optimistic revision guard: rejects stale/out-of-order auto-save payloads.
 */
export function shouldAcceptRevision(
	incomingRevisionId: number,
	storedRevisionId = 0,
): boolean {
	return Number(incomingRevisionId) > Number(storedRevisionId || 0);
}

/**
 * Checks whether submission/save arrives within authoritative server deadline + grace buffer (default 5s).
 */
export function isWithinServerDeadline(
	serverExpiresAt: Date | string,
	nowMs = Date.now(),
	graceBufferMs = 5000,
): boolean {
	const deadline = new Date(serverExpiresAt).getTime();
	if (!Number.isFinite(deadline)) return false;
	return nowMs <= deadline + graceBufferMs;
}

export interface EvaluatedQuestionScore {
	questionId: string;
	subtest: string;
	topic: string;
	questionType: QuestionType;
	earnedScore: number;
	maxScore: number;
	isMaximal: boolean;
	isAnswered: boolean;
	kraepelinMetrics?: {
		totalAnswered: number;
		totalCorrect: number;
		accuracyPercent: number;
		consistencyStdDev: number;
	};
}

/**
 * Evaluates a single polymorphic question answer using CAT/BKN or Kraepelin rules.
 */
export function evaluateQuestionAnswer(
	question: CbtQuestionLike,
	answer?: CbtAnswerRecord | null,
): EvaluatedQuestionScore {
	const questionId = question._id ? String(question._id) : '';
	const isDoubtful = Boolean(answer?.isDoubtful);
	void isDoubtful;

	if (question.questionType === 'MCQ_WEIGHTED') {
		const selected = answer?.selectedOptionId;
		const weights = question.optionWeights || {};
		const maxWeight = Math.max(
			5,
			...Object.values(weights).map((w) => Number(w) || 0),
		);
		const earned = selected ? Number(weights[selected] || 0) : 0;
		return {
			questionId,
			subtest: question.subtest,
			topic: question.topic,
			questionType: question.questionType,
			earnedScore: earned,
			maxScore: maxWeight,
			isMaximal: earned >= 5,
			isAnswered: Boolean(selected),
		};
	}

	if (question.questionType === 'KRAEPELIN_COLUMN') {
		const cols = question.kraepelinColumns || [];
		const inputs = answer?.kraepelinInputs || [];
		let totalAnswered = 0;
		let totalCorrect = 0;
		const colCounts: number[] = [];

		for (let c = 0; c < cols.length; c++) {
			const expected = cols[c].expectedUnits || [];
			const entered = inputs[c] || [];
			let colAnswered = 0;
			for (let r = 0; r < expected.length; r++) {
				if (
					entered[r] !== undefined &&
					entered[r] !== null &&
					!Number.isNaN(Number(entered[r]))
				) {
					colAnswered++;
					totalAnswered++;
					if (Number(entered[r]) === Number(expected[r])) {
						totalCorrect++;
					}
				}
			}
			colCounts.push(colAnswered);
		}

		const mean =
			colCounts.length > 0
				? colCounts.reduce((acc, v) => acc + v, 0) / colCounts.length
				: 0;
		const variance =
			colCounts.length > 0
				? colCounts.reduce((acc, v) => acc + (v - mean) ** 2, 0) /
					colCounts.length
				: 0;
		const consistencyStdDev = Number(Math.sqrt(variance).toFixed(2));
		const accuracyPercent =
			totalAnswered > 0
				? Number(((totalCorrect / totalAnswered) * 100).toFixed(1))
				: 0;

		return {
			questionId,
			subtest: question.subtest,
			topic: question.topic,
			questionType: question.questionType,
			earnedScore: totalCorrect,
			maxScore: cols.reduce(
				(acc, c) => acc + (c.expectedUnits?.length || 0),
				0,
			),
			isMaximal: accuracyPercent >= 85 && totalAnswered > 0,
			isAnswered: totalAnswered > 0,
			kraepelinMetrics: {
				totalAnswered,
				totalCorrect,
				accuracyPercent,
				consistencyStdDev,
			},
		};
	}

	if (question.questionType === 'DRAWING_CANVAS') {
		const hasDrawing = Boolean(answer?.drawingDataUrl);
		return {
			questionId,
			subtest: question.subtest,
			topic: question.topic,
			questionType: question.questionType,
			earnedScore: 0,
			maxScore: 0,
			isMaximal: hasDrawing,
			isAnswered: hasDrawing,
		};
	}

	// Standard MCQ_SINGLE / PASSAGE_GROUP
	const ptsCorrect = question.pointsCorrect ?? 5;
	const ptsWrong = question.pointsWrong ?? 0;
	const selected = answer?.selectedOptionId;
	const isCorrect = Boolean(selected && selected === question.correctOptionId);
	const earned = !selected ? 0 : isCorrect ? ptsCorrect : ptsWrong;

	return {
		questionId,
		subtest: question.subtest,
		topic: question.topic,
		questionType: question.questionType,
		earnedScore: earned,
		maxScore: ptsCorrect,
		isMaximal: isCorrect,
		isAnswered: Boolean(selected),
	};
}

export interface SessionScorecardResult {
	twkScore: number;
	tiuScore: number;
	tkpScore: number;
	otherScore: number;
	totalScore: number;
	passedPassingGrade: boolean;
	passingGradesUsed: Record<string, number>;
	answeredCount: number;
	totalQuestions: number;
	weakQuestionIds: string[];
	topicBreakdown: Array<{
		topic: string;
		subtest: string;
		earnedScore: number;
		maxScore: number;
		accuracyPercent: number;
		totalItems: number;
	}>;
	kraepelinSummary?: {
		totalAnswered: number;
		totalCorrect: number;
		accuracyPercent: number;
		consistencyStdDev: number;
	};
}

/**
 * Computes full SKD / Psikotes scorecard, Passing Grade check, Topic Mastery Heatmap (sorted weakest first),
 * and Smart Retry weak question IDs (wrong MCQ or TKP score < 5).
 */
export function computeSessionScorecard(
	questions: CbtQuestionLike[],
	answersMap: Record<string, CbtAnswerRecord>,
	passingGrades: Record<string, number> = SKD_PASSING_GRADES,
): SessionScorecardResult {
	let twkScore = 0;
	let tiuScore = 0;
	let tkpScore = 0;
	let otherScore = 0;
	let answeredCount = 0;
	const weakQuestionIds: string[] = [];

	const topicMap = new Map<
		string,
		{
			topic: string;
			subtest: string;
			earned: number;
			max: number;
			count: number;
		}
	>();
	let kraepelinSummary: SessionScorecardResult['kraepelinSummary'];

	for (const q of questions) {
		const qId = String(q._id);
		const ans = answersMap[qId];
		const ev = evaluateQuestionAnswer(q, ans);

		if (ev.isAnswered) answeredCount++;
		if (!ev.isMaximal && q.questionType !== 'DRAWING_CANVAS') {
			weakQuestionIds.push(qId);
		}
		if (ev.kraepelinMetrics) {
			kraepelinSummary = ev.kraepelinMetrics;
		}

		if (q.subtest === 'TWK') twkScore += ev.earnedScore;
		else if (q.subtest === 'TIU') tiuScore += ev.earnedScore;
		else if (q.subtest === 'TKP') tkpScore += ev.earnedScore;
		else otherScore += ev.earnedScore;

		const tKey = `${q.subtest}::${q.topic || 'Umum'}`;
		const cur = topicMap.get(tKey) || {
			topic: q.topic || 'Umum',
			subtest: q.subtest,
			earned: 0,
			max: 0,
			count: 0,
		};
		cur.earned += ev.earnedScore;
		cur.max += ev.maxScore;
		cur.count += 1;
		topicMap.set(tKey, cur);
	}

	const totalScore = twkScore + tiuScore + tkpScore + otherScore;

	// Check passing grades ONLY for subtests actually present in the package
	const presentSubtests = new Set(questions.map((q) => q.subtest));
	let passedPassingGrade = true;
	const effectiveThresholds: Record<string, number> = {};

	if (presentSubtests.has('TWK') && passingGrades.TWK) {
		effectiveThresholds.TWK = passingGrades.TWK;
		if (twkScore < passingGrades.TWK) passedPassingGrade = false;
	}
	if (presentSubtests.has('TIU') && passingGrades.TIU) {
		effectiveThresholds.TIU = passingGrades.TIU;
		if (tiuScore < passingGrades.TIU) passedPassingGrade = false;
	}
	if (presentSubtests.has('TKP') && passingGrades.TKP) {
		effectiveThresholds.TKP = passingGrades.TKP;
		if (tkpScore < passingGrades.TKP) passedPassingGrade = false;
	}

	const topicBreakdown = Array.from(topicMap.values())
		.map((t) => ({
			topic: t.topic,
			subtest: t.subtest,
			earnedScore: t.earned,
			maxScore: t.max,
			totalItems: t.count,
			accuracyPercent:
				t.max > 0 ? Number(((t.earned / t.max) * 100).toFixed(1)) : 0,
		}))
		.sort((a, b) => a.accuracyPercent - b.accuracyPercent);

	return {
		twkScore,
		tiuScore,
		tkpScore,
		otherScore,
		totalScore,
		passedPassingGrade,
		passingGradesUsed: effectiveThresholds,
		answeredCount,
		totalQuestions: questions.length,
		weakQuestionIds,
		topicBreakdown,
		kraepelinSummary,
	};
}

export interface RankingEntry {
	sessionId: string;
	totalScore: number;
	tkpScore: number;
	tiuScore: number;
	twkScore: number;
	submittedAt: Date | string;
}

/**
 * Official BKN SKD Tie-Breaker comparator:
 * Total Score DESC -> TKP DESC -> TIU DESC -> TWK DESC -> Earlier Submit Time ASC.
 */
export function compareBknRankings(a: RankingEntry, b: RankingEntry): number {
	if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
	if (b.tkpScore !== a.tkpScore) return b.tkpScore - a.tkpScore;
	if (b.tiuScore !== a.tiuScore) return b.tiuScore - a.tiuScore;
	if (b.twkScore !== a.twkScore) return b.twkScore - a.twkScore;
	return new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime();
}

export type ArchiveDocumentClass =
	| 'BANK_SOAL'
	| 'PEMBAHASAN'
	| 'PUSTAKA_MATERI'
	| 'REGULASI'
	| 'PSIKOTES_LANJUTAN';

/**
 * Classifies filenames from Soal CPNS archives into clean ingestion channels.
 */
export function classifyArchiveFilename(filename: string): {
	classification: ArchiveDocumentClass;
	subtest: SubtestCategory;
	topic: string;
	pairKey?: string;
} {
	const lower = filename.toLowerCase();

	let classification: ArchiveDocumentClass = 'BANK_SOAL';
	if (/pembahasan/.test(lower)) {
		classification = 'PEMBAHASAN';
	} else if (/koran|wartegg|menggambar|iq\s*test/.test(lower)) {
		classification = 'PSIKOTES_LANJUTAN';
	} else if (/formasi|penetapan|casn|permen|uu\b/.test(lower)) {
		classification = 'REGULASI';
	} else if (
		/buku|materi|rangkuman|daftar\s+kata|pilar|tutorial|e-?book/.test(lower)
	) {
		classification = 'PUSTAKA_MATERI';
	}

	let subtest: SubtestCategory = 'TWK';
	const isQuantitative =
		/tiu|intelegensi|sinonim|antonim|deret|seri|aritmatik|arismetik|logika|padanan|bakat|skolastik|matematika|hitungan|angka/.test(
			lower,
		);
	if (/tkp|karakteristik/.test(lower)) subtest = 'TKP';
	else if (/koran|wartegg|menggambar|iq\s*test/.test(lower)) {
		subtest = 'PSIKOTES';
	} else if (isQuantitative) {
		subtest = 'TIU';
	} else if (/psikotes/.test(lower)) {
		subtest = 'PSIKOTES';
	} else if (/toefl|english|inggris|reading/.test(lower)) {
		subtest = 'ENGLISH';
	} else if (/ekonomi|pemkab|pkpi|bidang/.test(lower)) {
		subtest = 'BIDANG';
	}

	let topic = filename
		.replace(/\.pdf$/i, '')
		.replace(/^[\d.]+\s*/, '')
		.trim();
	if (/tata\s*negara/.test(lower)) topic = 'Tata Negara';
	else if (/sejarah/.test(lower)) topic = 'Sejarah Nasional';
	else if (/uud|pancasila|pilar|falsafah|ideologi/.test(lower))
		topic = 'Pancasila & UUD 1945';
	else if (/bahasa\s*indonesia|kata\s*baku/.test(lower))
		topic = 'Bahasa Indonesia & EYD';
	else if (/kebijakan/.test(lower)) topic = 'Kebijakan Pemerintah';
	else if (/sinonim|persamaan\s*kata/.test(lower)) topic = 'Sinonim';
	else if (/antonim|lawan\s*kata/.test(lower)) topic = 'Antonim';
	else if (/deret|seri/.test(lower)) topic = 'Deret Angka';
	else if (/aritmatik|arismetik|matematika|hitungan|angka/.test(lower))
		topic = 'Aritmetika & Hitungan';
	else if (/logika/.test(lower)) topic = 'Logika Formil & Angka';
	else if (/tkp|karakteristik/.test(lower))
		topic = 'Profesionalisme & Pelayanan Publik';
	else if (/toefl|english|inggris|reading/.test(lower))
		topic = 'Reading & Structure';

	const yearMatch = lower.match(/(20\d{2}|tryout\s*ke-?\d+|ke-?\d+)/i);
	const pairKey = yearMatch ? yearMatch[1].replace(/\s+/g, '_') : undefined;

	return { classification, subtest, topic, pairKey };
}

export interface ExtractedMcqDraft {
	questionNumber: number;
	stem: string;
	options: CbtQuestionOption[];
	correctOptionId?: string;
	mainExplanation?: string;
}

/**
 * Extractor fallback for older PDFs that use lowercase options (a. ... e.)
 * and do not include answer-key markers in the question file.
 */
export function extractLowercaseMcqFromText(
	rawText: string,
	maxItems = 500,
): ExtractedMcqDraft[] {
	const text = rawText
		.replace(/\u00a0/g, ' ')
		.replace(/\r/g, '\n')
		.replace(/\f/g, '\n')
		.replace(/[ \t]+/g, ' ')
		.replace(/\n{3,}/g, '\n\n');

	const blockRegex =
		/(?:^|\n)\s*(\d{1,3})(?:[.)][ \t]+|[ \t]*\n)\s*([\s\S]*?)(?=(?:\n\s*\d{1,3}(?:[.)][ \t]+|[ \t]*\n))|\s*$)/g;
	const drafts: ExtractedMcqDraft[] = [];
	let match: RegExpExecArray | null;

	while ((match = blockRegex.exec(text)) !== null && drafts.length < maxItems) {
		const body = match[2].trim();
		const optionAMatch = body.match(/(?:^|\s)[Aa][.)]\s+/);
		if (!optionAMatch || optionAMatch.index === undefined) continue;

		const stem = body.slice(0, optionAMatch.index).replace(/\s+/g, ' ').trim();
		if (stem.length < 8) continue;

		const optionsBlock = body.slice(optionAMatch.index);
		const options: CbtQuestionOption[] = [];
		const optionRegex =
			/(?:^|\s)([A-Ea-e])[.)]\s+([\s\S]*?)(?=(?:\s+[A-Ea-e][.)]\s+)|$)/g;
		let optionMatch: RegExpExecArray | null;
		while ((optionMatch = optionRegex.exec(optionsBlock)) !== null) {
			const optionText = optionMatch[2].replace(/\s+/g, ' ').trim();
			if (optionText) {
				options.push({ id: optionMatch[1].toUpperCase(), text: optionText });
			}
		}

		if (options.length < 4) continue;
		drafts.push({
			questionNumber: Number(match[1]),
			stem,
			options,
		});
	}

	return drafts;
}

/**
 * Extracts structured numbered MCQ items (1. ... A. ... B. ... C. ... D. ... E. ... Jawaban: X)
 * from normalized PDF text into staging drafts.
 */
export function extractStructuredMcqFromText(
	rawText: string,
	maxItems = 50,
): ExtractedMcqDraft[] {
	// Normalize non-breaking spaces and excessive newlines
	const clean = rawText
		.replace(/\u00a0/g, ' ')
		.replace(/\r/g, '\n')
		.replace(/[ \t]+/g, ' ')
		.replace(/CPNSONLINE\s+INDONESIA[\s\S]*?WWW\.CPNSONLINE\.COM\s*\d*/gi, '\n')
		.replace(/\n{3,}/g, '\n\n');

	// Support numbered questions in "1.", "1)", and "1 -" formats.
	const blockRegex =
		/(?:^|\n)\s*(\d{1,3})(?:[.)][ \t]+|[ \t]*\n)\s*([\s\S]*?)(?=(?:\n\s*\d{1,3}(?:[.)][ \t]+|[ \t]*\n))|\s*$)/g;

	const drafts: ExtractedMcqDraft[] = [];
	let match: RegExpExecArray | null;

	while (
		(match = blockRegex.exec(clean)) !== null &&
		drafts.length < maxItems
	) {
		const qNum = Number(match[1]);
		const body = match[2].trim();
		if (body.length < 20) continue;

		// Support both uppercase and lowercase option labels.
		const optAMatch = body.match(/(?:^|\s)A[.)]\s+/i);
		const optBMatch = body.match(/(?:^|\s)B[.)]\s+/i);
		if (!optAMatch || !optBMatch || optAMatch.index === undefined) continue;

		const stem = body.slice(0, optAMatch.index).replace(/\s+/g, ' ').trim();
		if (stem.length < 10) continue;

		const afterA = body.slice(optAMatch.index);
		const ansMatch = afterA.match(
			/\b(?:JAWABAN|KUNCI)\s*[:\-]\s*([A-E])(?:[.)]?\s*)([\s\S]*)$/i,
		);
		const optionsBlock = ansMatch ? afterA.slice(0, ansMatch.index) : afterA;

		const options: CbtQuestionOption[] = [];
		const optRegex = /(?:^|\s)([A-E])\.\s+([\s\S]*?)(?=(?:\s+[A-E]\.\s+)|$)/g;
		let om: RegExpExecArray | null;
		while ((om = optRegex.exec(optionsBlock)) !== null) {
			options.push({
				id: om[1].toUpperCase(),
				text: om[2].replace(/\s+/g, ' ').trim(),
			});
		}

		if (options.length < 4) continue;

		const correctOptionId = ansMatch?.[1]?.toUpperCase();
		const mainExplanation =
			ansMatch?.[2]?.replace(/\s+/g, ' ').trim() || undefined;

		drafts.push({
			questionNumber: qNum,
			stem,
			options,
			correctOptionId,
			mainExplanation,
		});
	}

	return drafts;
}
