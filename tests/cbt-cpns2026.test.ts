import { describe, expect, it } from 'vitest';
import { CPNS_2026_HOTS_FULL_SET } from '../server/data/cbt-cpns-2026-hots';

describe('CPNS 2026 Full HOTS Package (110 Soal + TIU Figural SVG)', () => {
	it('contains exactly 110 questions split 30 TWK + 35 TIU + 45 TKP', () => {
		const qs = CPNS_2026_HOTS_FULL_SET.questions;
		expect(qs).toHaveLength(110);

		const twk = qs.filter((q) => q.subtest === 'TWK');
		const tiu = qs.filter((q) => q.subtest === 'TIU');
		const tkp = qs.filter((q) => q.subtest === 'TKP');

		expect(twk).toHaveLength(30);
		expect(tiu).toHaveLength(35);
		expect(tkp).toHaveLength(45);
	});

	it('includes 12 TIU Figural questions (24-35) with valid SVG graphics on options', () => {
		const tiuFigurals = CPNS_2026_HOTS_FULL_SET.questions.filter(
			(q) => q.subtest === 'TIU' && q.questionNumber >= 24,
		);
		expect(tiuFigurals).toHaveLength(12);
		for (const q of tiuFigurals) {
			expect(q.options?.length).toBe(5);
			expect(q.options?.every((o) => typeof o.svg === 'string' && o.svg.includes('<svg'))).toBe(true);
			expect(['A', 'B', 'C', 'D', 'E']).toContain(q.correctOptionId);
			expect(q.explanationBlocks?.mainExplanation?.length).toBeGreaterThan(20);
		}
	});

	it('ensures all TWK and TIU questions have valid keys and full explanations', () => {
		const binaryQs = CPNS_2026_HOTS_FULL_SET.questions.filter(
			(q) => q.subtest === 'TWK' || q.subtest === 'TIU',
		);
		for (const q of binaryQs) {
			expect(q.questionType).toBe('MCQ_SINGLE');
			expect(q.options?.map((o) => o.id)).toEqual(['A', 'B', 'C', 'D', 'E']);
			expect(['A', 'B', 'C', 'D', 'E']).toContain(q.correctOptionId);
			expect(q.explanationBlocks?.mainExplanation?.trim().length).toBeGreaterThan(15);
			expect(q.explanationBlocks?.quickTrick?.trim().length).toBeGreaterThan(5);
		}
	});

	it('ensures all 45 TKP questions have distinct 1-5 option weights and complete per-option rationale', () => {
		const tkpQs = CPNS_2026_HOTS_FULL_SET.questions.filter((q) => q.subtest === 'TKP');
		expect(tkpQs).toHaveLength(45);
		for (const q of tkpQs) {
			expect(q.questionType).toBe('MCQ_WEIGHTED');
			const weights = Object.values(q.optionWeights || {}).sort((a, b) => a - b);
			expect(weights).toEqual([1, 2, 3, 4, 5]);
			for (const id of ['A', 'B', 'C', 'D', 'E']) {
				expect(q.optionRationale?.[id]?.trim().length).toBeGreaterThan(8);
			}
		}
	});
});
