import CbtQuestion from '~/server/models/CbtQuestion';
import CbtPackage from '~/server/models/CbtPackage';
import { ensureAdminForCbt } from '~/server/services/cbt/cbt-session.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		if (!ensureAdminForCbt(event)) return;
		const body = await readBody(event);
		const {
			program,
			subtest,
			topic,
			questionType,
			passageText,
			stem,
			options,
			correctOptionId,
			optionWeights,
			explanationBlocks,
			materialId,
			difficulty,
			packageId,
		} = body || {};

		const optionIds = (Array.isArray(options) ? options : []).map(
			(option: any) =>
				String(option.id || '')
					.trim()
					.toUpperCase(),
		);
		const explanation = String(explanationBlocks?.mainExplanation || '').trim();
		if (
			!stem ||
			!['TWK', 'TIU', 'TKP', 'ENGLISH', 'PSIKOTES', 'BIDANG'].includes(
				subtest,
			) ||
			optionIds.length < 4 ||
			optionIds.length > 5 ||
			new Set(optionIds).size !== optionIds.length ||
			!optionIds.includes(String(correctOptionId || '').toUpperCase()) ||
			!explanation
		) {
			return sendApiError(
				event,
				400,
				'invalid_question',
				'Soal harus memiliki subtes valid, 4-5 opsi unik, kunci yang cocok, dan pembahasan.',
			);
		}
		const normalizedOptions = options.map((option: any) => ({
			id: String(option.id).trim().toUpperCase(),
			text: String(option.text || '').trim(),
		}));
		if (normalizedOptions.some((option: any) => !option.text)) {
			return sendApiError(
				event,
				400,
				'invalid_question',
				'Teks setiap opsi wajib diisi.',
			);
		}
		const normalizedSubtest = String(subtest);
		const normalizedKey = String(correctOptionId).toUpperCase();
		const normalizedWeights =
			optionWeights ||
			(normalizedSubtest === 'TKP'
				? Object.fromEntries(
						normalizedOptions.map((option: any) => [
							option.id,
							option.id === normalizedKey ? 5 : 3,
						]),
					)
				: undefined);

		const created = await CbtQuestion.create({
			program: program || 'SKD CPNS',
			subtest,
			topic: topic || 'Umum',
			questionType:
				questionType || (subtest === 'TKP' ? 'MCQ_WEIGHTED' : 'MCQ_SINGLE'),
			passageText,
			stem,
			options: normalizedOptions,
			correctOptionId: normalizedKey,
			optionWeights: normalizedWeights,
			explanationBlocks,
			materialId: materialId || undefined,
			difficulty: difficulty || 'MEDIUM',
			status: 'PUBLISHED',
		});

		if (packageId) {
			await CbtPackage.updateOne(
				{ _id: packageId },
				{ $addToSet: { questionIds: created._id } },
			);
		}

		return sendSuccess(event, created, 201);
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menyimpan butir soal',
		);
	}
});
