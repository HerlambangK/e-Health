import { describe, expect, it } from 'vitest';
import {
	computeSessionScorecard,
	classifyArchiveFilename,
	evaluateQuestionAnswer,
	extractLowercaseMcqFromText,
	extractStructuredMcqFromText,
} from '../server/utils/cbt-engine';
import { CPNS_2026_PRACTICE_SETS } from '../server/data/cbt-cpns-2026';

describe('CBT PDF question extraction and scoring', () => {
	it('classifies arithmetic PDFs as TIU while keeping Koran tests in Psikotes', () => {
		expect(
			classifyArchiveFilename('Soal Psikotest Logika Angka.pdf'),
		).toMatchObject({
			subtest: 'TIU',
			topic: 'Aritmetika & Hitungan',
		});
		expect(classifyArchiveFilename('Soal Psikotest Koran.pdf').subtest).toBe(
			'PSIKOTES',
		);
	});

	it('extracts questions numbered on their own line and reads a multiline answer key', () => {
		const text = [
			'1',
			'Contoh pertanyaan yang cukup panjang untuk diuji?',
			'A. Jawaban pertama',
			'B. Jawaban kedua',
			'C. Jawaban ketiga',
			'D. Jawaban keempat',
			'JAWABAN:',
			'B. Jawaban kedua',
			'Pembahasan menjelaskan alasan jawaban kedua benar.',
		].join('\n');

		const [draft] = extractStructuredMcqFromText(text);

		expect(draft).toMatchObject({
			questionNumber: 1,
			correctOptionId: 'B',
			mainExplanation: expect.stringContaining('Pembahasan'),
		});
		expect(draft.options).toHaveLength(4);
	});

	it('extracts lowercase options when a PDF has flattened line breaks', () => {
		const text =
			'1) Contoh pertanyaan yang cukup panjang? a) Satu b) Dua c) Tiga d) Empat';
		const [draft] = extractLowercaseMcqFromText(text);

		expect(draft.options.map((option) => option.id)).toEqual([
			'A',
			'B',
			'C',
			'D',
		]);
	});

	it('computes CBT score from the published answer key', () => {
		const scorecard = computeSessionScorecard(
			[
				{
					_id: 'question-1',
					subtest: 'TWK',
					topic: 'Tata Negara',
					questionType: 'MCQ_SINGLE',
					stem: 'Pertanyaan',
					options: [
						{ id: 'A', text: 'Salah' },
						{ id: 'B', text: 'Benar' },
					],
					correctOptionId: 'B',
					pointsCorrect: 5,
					pointsWrong: 0,
				},
			],
			{ 'question-1': { selectedOptionId: 'B', revisionId: 1 } },
			{ TWK: 5, TIU: 80, TKP: 166 },
		);

		expect(scorecard.totalScore).toBe(5);
		expect(scorecard.twkScore).toBe(5);
		expect(scorecard.passedPassingGrade).toBe(true);
	});
});

describe('CPNS 2026 practice CBT sets', () => {
	it('contains three balanced 15-question sets with detailed explanations', () => {
		expect(CPNS_2026_PRACTICE_SETS).toHaveLength(3);
		for (const set of CPNS_2026_PRACTICE_SETS) {
			expect(set.questions, set.code).toHaveLength(15);
			for (const subtest of ['TWK', 'TIU', 'TKP']) {
				expect(
					set.questions.filter((question) => question.subtest === subtest),
				).toHaveLength(5);
			}
			for (const question of set.questions) {
				expect(question.options).toHaveLength(5);
				expect(
					question.options.some(
						(option) => option.id === question.correctOptionId,
					),
				).toBe(true);
				expect(
					question.explanationBlocks.mainExplanation.length,
				).toBeGreaterThan(100);
				expect(
					question.explanationBlocks.distractorNote.length,
				).toBeGreaterThan(30);
			}
		}
	});

	it('scores TIU answer keys and every TKP choice using the configured weights', () => {
		const sets = CPNS_2026_PRACTICE_SETS;
		const speedQuestion = sets[1].questions.find(
			(question) => question.topic === 'Kecepatan dan waktu tempuh',
		)!;
		const averageQuestion = sets[1].questions.find(
			(question) => question.topic === 'Rata-rata',
		)!;
		expect(speedQuestion.correctOptionId).toBe('A');
		expect(averageQuestion.correctOptionId).toBe('C');

		for (const set of sets) {
			for (const question of set.questions.filter(
				(item) => item.subtest === 'TKP',
			)) {
				const weights = Object.values(question.optionWeights || {}).map(Number);
				expect(weights, `${set.code}: ${question.stem}`).toHaveLength(5);
				expect(weights.every((weight) => weight >= 1 && weight <= 5)).toBe(
					true,
				);
				expect(question.optionWeights?.[question.correctOptionId]).toBe(5);
				expect(Object.keys(question.optionRationale || {})).toHaveLength(5);
				const score = evaluateQuestionAnswer(question, {
					selectedOptionId: question.correctOptionId,
					revisionId: 1,
				});
				expect(score.earnedScore).toBe(5);
				expect(score.isMaximal).toBe(true);
			}
		}
	});
});
