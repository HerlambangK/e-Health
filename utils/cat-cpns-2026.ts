export type Cat2026Subtest = 'TWK' | 'TIU' | 'TKP';

export type Cat2026Jalur =
	| 'UMUM'
	| 'CUMLAUDE_DIASPORA'
	| 'DISABILITAS_PAPUA';

export interface Cat2026SubtestInfo {
	key: Cat2026Subtest;
	label: string;
	fullName: string;
	questionCount: number;
	maxScore: number;
	passingGrade: number;
	scoring: string;
}

export const CAT_2026_SUBTESTS: Record<Cat2026Subtest, Cat2026SubtestInfo> = {
	TWK: {
		key: 'TWK',
		label: 'TWK',
		fullName: 'Tes Wawasan Kebangsaan',
		questionCount: 30,
		maxScore: 150,
		passingGrade: 65,
		scoring: 'Benar +5, salah/kosong 0',
	},
	TIU: {
		key: 'TIU',
		label: 'TIU',
		fullName: 'Tes Intelegensia Umum',
		questionCount: 35,
		maxScore: 175,
		passingGrade: 80,
		scoring: 'Benar +5, salah/kosong 0',
	},
	TKP: {
		key: 'TKP',
		label: 'TKP',
		fullName: 'Tes Karakteristik Pribadi',
		questionCount: 45,
		maxScore: 225,
		passingGrade: 166,
		scoring: 'Skala 1–5 per opsi, kosong 0',
	},
};

export const CAT_2026_QUESTION_COUNT = 110;
export const CAT_2026_DURATION_SECONDS = 6000; // 100 menit
export const CAT_2026_MAX_SCORE = 550;
export const CAT_2026_TOTAL_PASSING_GRADE = 311;
export const CAT_2026_REGULATION = 'KepmenPANRB Nomor 674 Tahun 2026';

export interface Cat2026SpecialJalurRule {
	key: Exclude<Cat2026Jalur, 'UMUM'>;
	label: string;
	minTotalScore: number;
	minTiuScore: number;
	description: string;
}

export const CAT_2026_SPECIAL_JALUR: Cat2026SpecialJalurRule[] = [
	{
		key: 'CUMLAUDE_DIASPORA',
		label: 'Cum Laude & Diaspora',
		minTotalScore: 311,
		minTiuScore: 85,
		description: 'Skor kumulatif minimal 311 dengan nilai TIU minimal 85.',
	},
	{
		key: 'DISABILITAS_PAPUA',
		label: 'Penyandang Disabilitas & Putra/Putri Papua',
		minTotalScore: 286,
		minTiuScore: 60,
		description: 'Skor kumulatif minimal 286 dengan nilai TIU minimal 60.',
	},
];

export interface Cat2026ScoreInput {
	twk: number;
	tiu: number;
	tkp: number;
}

export interface Cat2026SubtestResult {
	key: Cat2026Subtest;
	label: string;
	score: number;
	passingGrade: number;
	passed: boolean;
	missing: number;
}

export interface Cat2026Evaluation {
	jalur: Cat2026Jalur;
	totalScore: number;
	maxScore: number;
	totalPassingGrade: number;
	subtests: Cat2026SubtestResult[];
	totalPassed: boolean;
	tiuMinimumPassed: boolean;
	passed: boolean;
	missingTotal: number;
	missingTiu: number;
	thresholdLabel: string;
}

/**
 * Evaluates an SKD CPNS 2026 scorecard using the official passing grades.
 * Formasi umum: TWK 65, TIU 80, TKP 166, dan total kumulatif 311.
 * Jalur khusus: hanya memakai ambang skor kumulatif + nilai minimal TIU.
 */
export function evaluateCat2026(
	score: Cat2026ScoreInput,
	jalur: Cat2026Jalur = 'UMUM',
): Cat2026Evaluation {
	const totalScore = Number(score.twk || 0) + Number(score.tiu || 0) + Number(score.tkp || 0);

	const subtests: Cat2026SubtestResult[] = (
		Object.keys(CAT_2026_SUBTESTS) as Cat2026Subtest[]
	).map((key) => {
		const info = CAT_2026_SUBTESTS[key];
		const raw = Number((score as any)[key.toLowerCase()] ?? 0);
		const passed = jalur === 'UMUM' ? raw >= info.passingGrade : true;
		return {
			key,
			label: info.label,
			score: raw,
			passingGrade: info.passingGrade,
			passed,
			missing: Math.max(0, info.passingGrade - raw),
		};
	});

	const totalPassingGrade =
		jalur === 'UMUM'
			? CAT_2026_TOTAL_PASSING_GRADE
			: CAT_2026_SPECIAL_JALUR.find((item) => item.key === jalur)?.minTotalScore ??
				CAT_2026_TOTAL_PASSING_GRADE;
	const tiuMinimum =
		jalur === 'UMUM'
			? CAT_2026_SUBTESTS.TIU.passingGrade
			: CAT_2026_SPECIAL_JALUR.find((item) => item.key === jalur)?.minTiuScore ?? 0;

	const totalPassed = totalScore >= totalPassingGrade;
	const tiuMinimumPassed = Number(score.tiu || 0) >= tiuMinimum;
	const subtestPassed = subtests.every((item) => item.passed);

	return {
		jalur,
		totalScore,
		maxScore: CAT_2026_MAX_SCORE,
		totalPassingGrade,
		subtests,
		totalPassed,
		tiuMinimumPassed,
		passed: totalPassed && tiuMinimumPassed && subtestPassed,
		missingTotal: Math.max(0, totalPassingGrade - totalScore),
		missingTiu: Math.max(0, tiuMinimum - Number(score.tiu || 0)),
		thresholdLabel:
			jalur === 'UMUM'
				? 'Formasi Umum'
				: CAT_2026_SPECIAL_JALUR.find((item) => item.key === jalur)?.label ||
					'Jalur Khusus',
	};
}

export function formatCat2026Duration(seconds = CAT_2026_DURATION_SECONDS): string {
	const minutes = Math.round(seconds / 60);
	return `${minutes} menit`;
}
