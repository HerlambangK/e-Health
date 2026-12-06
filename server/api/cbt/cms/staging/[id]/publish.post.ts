import CbtPackage from '~/server/models/CbtPackage';
import CbtQuestion from '~/server/models/CbtQuestion';
import CbtStagingDocument from '~/server/models/CbtStagingDocument';
import { ensureAdminForCbt } from '~/server/services/cbt/cbt-session.service';
import { syncCbtArchivePackages } from '~/server/services/cbt/cbt-ingestion.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		if (!ensureAdminForCbt(event)) return;
		const id = getRouterParam(event, 'id');
		const body = await readBody(event).catch(() => ({}));

		const doc = await CbtStagingDocument.findById(id);
		if (!doc) {
			return sendApiError(
				event,
				404,
				'not_found',
				'Dokumen staging tidak ditemukan',
			);
		}
		if (doc.isDuplicate) {
			return sendApiError(
				event,
				409,
				'duplicate_document',
				`File ini terdeteksi duplikat SHA-256 dari ${doc.duplicateOfFileName}`,
			);
		}
		if (doc.stagingStatus === 'PUBLISHED') {
			return sendApiError(
				event,
				409,
				'already_published',
				'Dokumen staging ini sudah dipublikasikan',
			);
		}

		const sampleDrafts = Array.isArray(body?.sampleDrafts)
			? body.sampleDrafts
			: doc.sampleDrafts;
		if (!sampleDrafts?.length) {
			return sendApiError(
				event,
				400,
				'no_questions',
				'Dokumen ini tidak memiliki butir soal terstruktur di staging.',
			);
		}
		for (const [index, draft] of sampleDrafts.entries()) {
			const optionIds = (draft.options || []).map((option: any) =>
				String(option.id),
			);
			if (
				!String(draft.stem || '').trim() ||
				optionIds.length < 4 ||
				new Set(optionIds).size !== optionIds.length ||
				!optionIds.includes(String(draft.correctOptionId || '')) ||
				!String(draft.mainExplanation || '').trim()
			) {
				return sendApiError(
					event,
					400,
					'invalid_question',
					`Soal nomor ${draft.questionNumber || index + 1} harus memiliki pertanyaan, minimal 4 opsi unik, kunci yang cocok, dan pembahasan.`,
				);
			}
		}

		const createdQuestions = await CbtQuestion.insertMany(
			sampleDrafts.map((d: any) => ({
				program: 'SKD CPNS',
				subtest: doc.subtest || 'TWK',
				topic: doc.topic || 'Umum',
				questionType: doc.subtest === 'TKP' ? 'MCQ_WEIGHTED' : 'MCQ_SINGLE',
				stem: d.stem,
				options: d.options,
				correctOptionId: d.correctOptionId,
				optionWeights:
					doc.subtest === 'TKP' && d.correctOptionId
						? Object.fromEntries(
								d.options.map((o: any) => [
									o.id,
									o.id === d.correctOptionId ? 5 : 3,
								]),
							)
						: undefined,
				explanationBlocks: d.mainExplanation
					? {
							mainExplanation: d.mainExplanation,
							referenceLabel: doc.fileName,
						}
					: undefined,
				status: 'PUBLISHED',
				sourceFileHash: doc.fileHash,
				sourceFileName: doc.fileName,
				questionNumber: d.questionNumber,
			})),
		);

		doc.stagingStatus = 'PUBLISHED';
		await doc.save();

		if (body?.packageId) {
			await CbtPackage.updateOne(
				{ _id: body.packageId },
				{
					$addToSet: {
						questionIds: { $each: createdQuestions.map((q) => q._id) },
					},
				},
			);
		}
		const archivePackages = await syncCbtArchivePackages();
		const publishedIds = new Set(
			createdQuestions.map((question) => String(question._id)),
		);
		const archivePackage = archivePackages.find((pkg) =>
			pkg.questionIds?.some((questionId: any) =>
				publishedIds.has(String(questionId)),
			),
		);

		return sendSuccess(event, {
			publishedCount: createdQuestions.length,
			questionIds: createdQuestions.map((q) => q._id),
			packageTitle: archivePackage?.title,
		});
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memublikasikan soal dari staging',
		);
	}
});
