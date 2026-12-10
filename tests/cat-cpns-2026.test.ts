import { describe, expect, it } from 'vitest';
import {
	CAT_2026_DURATION_SECONDS,
	CAT_2026_MAX_SCORE,
	CAT_2026_QUESTION_COUNT,
	CAT_2026_SUBTESTS,
	CAT_2026_TOTAL_PASSING_GRADE,
	evaluateCat2026,
	formatCat2026Duration,
} from '../utils/cat-cpns-2026';
import { CPNS_2026_HOTS_FULL_SET } from '../server/data/cbt-cpns-2026-hots';

describe('SKD CPNS 2026 CAT regulation', () => {
	it('uses 110 questions, 100 minutes, 550 maximum score, and 311 total passing grade', () => {
		const subtests = Object.values(CAT_2026_SUBTESTS);
		expect(subtests.reduce((sum, item) => sum + item.questionCount, 0)).toBe(
			CAT_2026_QUESTION_COUNT,
		);
		expect(subtests.reduce((sum, item) => sum + item.maxScore, 0)).toBe(
			CAT_2026_MAX_SCORE,
		);
		expect(subtests.reduce((sum, item) => sum + item.passingGrade, 0)).toBe(
			CAT_2026_TOTAL_PASSING_GRADE,
		);
		expect(formatCat2026Duration()).toBe('100 menit');
		expect(CAT_2026_DURATION_SECONDS).toBe(6000);
		expect(CAT_2026_SUBTESTS.TWK).toMatchObject({
			questionCount: 30,
			maxScore: 150,
			passingGrade: 65,
		});
		expect(CAT_2026_SUBTESTS.TIU).toMatchObject({
			questionCount: 35,
			maxScore: 175,
			passingGrade: 80,
		});
		expect(CAT_2026_SUBTESTS.TKP).toMatchObject({
			questionCount: 45,
			maxScore: 225,
			passingGrade: 166,
		});
	});

	it('passes the general formation only when all subtests and total reach the thresholds', () => {
		const passed = evaluateCat2026({ twk: 65, tiu: 80, tkp: 166 });
		expect(passed.totalScore).toBe(311);
		expect(passed.totalPassed).toBe(true);
		expect(passed.passed).toBe(true);

		const failedTiu = evaluateCat2026({ twk: 80, tiu: 75, tkp: 180 });
		expect(failedTiu.totalScore).toBe(335);
		expect(failedTiu.totalPassed).toBe(true);
		expect(failedTiu.passed).toBe(false);
		expect(failedTiu.subtests.find((item) => item.key === 'TIU')?.missing).toBe(
			5,
		);

		const failedTwk = evaluateCat2026({ twk: 60, tiu: 90, tkp: 180 });
		expect(failedTwk.passed).toBe(false);
		expect(failedTwk.subtests.find((item) => item.key === 'TWK')?.passed).toBe(
			false,
		);
	});

	it('applies special formation rules: Cum Laude/Diaspora 311 + TIU 85, Disabilitas/Papua 286 + TIU 60', () => {
		const cumLaude = evaluateCat2026(
			{ twk: 70, tiu: 80, tkp: 166 },
			'CUMLAUDE_DIASPORA',
		);
		expect(cumLaude.totalScore).toBe(316);
		expect(cumLaude.totalPassed).toBe(true);
		expect(cumLaude.passed).toBe(false);
		expect(cumLaude.missingTiu).toBe(5);

		const cumLaudePassed = evaluateCat2026(
			{ twk: 70, tiu: 85, tkp: 166 },
			'CUMLAUDE_DIASPORA',
		);
		expect(cumLaudePassed.passed).toBe(true);

		const disabilitas = evaluateCat2026(
			{ twk: 60, tiu: 60, tkp: 166 },
			'DISABILITAS_PAPUA',
		);
		expect(disabilitas.totalScore).toBe(286);
		expect(disabilitas.passed).toBe(true);

		const disabilitasFailed = evaluateCat2026(
			{ twk: 70, tiu: 55, tkp: 166 },
			'DISABILITAS_PAPUA',
		);
		expect(disabilitasFailed.totalPassed).toBe(true);
		expect(disabilitasFailed.passed).toBe(false);
		expect(disabilitasFailed.missingTiu).toBe(5);
	});
});

describe('CPNS 2026 CAT question bank taxonomy', () => {
	const questions = CPNS_2026_HOTS_FULL_SET.questions;

	it('matches the 2026 composition and duration', () => {
		expect(questions).toHaveLength(110);
		expect(
			questions.filter((question) => question.subtest === 'TWK'),
		).toHaveLength(30);
		expect(
			questions.filter((question) => question.subtest === 'TIU'),
		).toHaveLength(35);
		expect(
			questions.filter((question) => question.subtest === 'TKP'),
		).toHaveLength(45);
		expect(CPNS_2026_HOTS_FULL_SET.durationSeconds).toBe(6000);
		expect(
			Object.values(CPNS_2026_HOTS_FULL_SET.passingGrades).reduce(
				(sum, score) => sum + score,
				0,
			),
		).toBe(311);
	});

	it('uses the updated TWK emphasis: nationalism, integrity, defense, consensus, and Bahasa Indonesia', () => {
		const topics = questions
			.filter((question) => question.subtest === 'TWK')
			.map((question) => question.topic)
			.join(' | ');
		expect(topics).not.toContain('Pilar Negara');
		expect(topics).toContain('Empat Konsensus Kebangsaan');
		expect(topics).toContain('Nasionalisme');
		expect(topics).toContain('Integritas');
		expect(topics).toContain('Bela Negara');
		expect(topics).toContain('Bahasa Indonesia');
	});

	it('replaces text analogy with inductive reasoning and odd-one-out figural with matrices', () => {
		const tiuTopics = questions
			.filter((question) => question.subtest === 'TIU')
			.map((question) => question.topic);
		expect(tiuTopics.filter((topic) => topic === 'Penalaran Induktif')).toHaveLength(
			3,
		);
		expect(
			tiuTopics.filter((topic) => topic === 'TIU Figural — Penalaran Matriks'),
		).toHaveLength(3);
		expect(
			tiuTopics.filter(
				(topic) =>
					topic === 'Analogi Verbal' ||
					topic === 'Analogi Keilmuan' ||
					topic === 'Analogi Alat & Objek',
			),
		).toHaveLength(0);
		expect(tiuTopics).not.toContain('TIU Figural — Ketidaksamaan Gambar');
		expect(tiuTopics).not.toContain('TIU Figural — Ketidaksamaan Rotasi 2D');
	});

	it('covers the six TKP behavioural aspects with 1–5 weights', () => {
		const tkp = questions.filter((question) => question.subtest === 'TKP');
		const expectedTopics = [
			'Pelayanan Publik',
			'Jejaring Kerja',
			'Sosial Budaya',
			'Adaptasi terhadap Perkembangan TIK',
			'Profesionalisme',
			'Anti Radikalisme',
		];
		for (const topic of expectedTopics) {
			expect(tkp.some((question) => question.topic === topic), topic).toBe(true);
		}
		for (const question of tkp) {
			const weights = Object.values(question.optionWeights || {})
				.map(Number)
				.sort((a, b) => a - b);
			expect(weights).toEqual([1, 2, 3, 4, 5]);
		}
	});
});
