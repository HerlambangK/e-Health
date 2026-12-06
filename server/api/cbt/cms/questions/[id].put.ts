import CbtQuestion from '~/server/models/CbtQuestion';
import { ensureAdminForCbt } from '~/server/services/cbt/cbt-session.service';
import { syncCbtArchivePackages } from '~/server/services/cbt/cbt-ingestion.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		if (!ensureAdminForCbt(event)) return;
		const id = getRouterParam(event, 'id');
		const body = await readBody(event);
		const subtest = String(body?.subtest || '');
		const options = (Array.isArray(body?.options) ? body.options : []).map(
			(option: any) => ({
				id: String(option.id || '')
					.trim()
					.toUpperCase(),
				text: String(option.text || '').trim(),
			}),
		);
		const optionIds = options.map((option: any) => option.id);
		const correctOptionId = String(body?.correctOptionId || '')
			.trim()
			.toUpperCase();
		const explanationBlocks = {
			mainExplanation: String(
				body?.explanationBlocks?.mainExplanation || '',
			).trim(),
			distractorNote: String(
				body?.explanationBlocks?.distractorNote || '',
			).trim(),
			quickTrick: String(body?.explanationBlocks?.quickTrick || '').trim(),
			referenceLabel: String(
				body?.explanationBlocks?.referenceLabel || '',
			).trim(),
		};

		if (
			!String(body?.stem || '').trim() ||
			!['TWK', 'TIU', 'TKP', 'ENGLISH', 'PSIKOTES', 'BIDANG'].includes(
				subtest,
			) ||
			options.length < 4 ||
			options.length > 5 ||
			new Set(optionIds).size !== optionIds.length ||
			options.some((option: any) => !option.id || !option.text) ||
			!optionIds.includes(correctOptionId) ||
			!explanationBlocks.mainExplanation
		) {
			return sendApiError(
				event,
				400,
				'invalid_question',
				'Soal harus memiliki subtes valid, 4-5 opsi unik, kunci yang cocok, dan pembahasan.',
			);
		}

		const optionWeights =
			subtest === 'TKP'
				? Object.fromEntries(
						options.map((option: any) => [
							option.id,
							option.id === correctOptionId ? 5 : 3,
						]),
					)
				: undefined;
		const updated = await CbtQuestion.findByIdAndUpdate(
			id,
			{
				$set: {
					program: String(body?.program || 'SKD CPNS').trim(),
					subtest,
					topic: String(body?.topic || 'Umum').trim(),
					questionType: subtest === 'TKP' ? 'MCQ_WEIGHTED' : 'MCQ_SINGLE',
					stem: String(body.stem).trim(),
					options,
					correctOptionId,
					optionWeights,
					explanationBlocks,
					materialId: body?.materialId || undefined,
					difficulty: body?.difficulty || 'MEDIUM',
				},
			},
			{ new: true, runValidators: true },
		).lean();

		if (!updated) {
			return sendApiError(
				event,
				404,
				'not_found',
				'Soal tidak ditemukan di Bank Soal.',
			);
		}

		await syncCbtArchivePackages();
		return sendSuccess(event, updated);
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memperbarui soal CBT',
		);
	}
});
