import ObjectProfile from '~/server/models/ObjectProfile';
import { isValidObjectEmbedding } from '~/utils/face-recognition';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const body = await readBody(event);
		const { label, categoryTag, cocoClassHint, embeddings, thumbnailDataUrl } = body || {};

		if (!label || !String(label).trim()) {
			return sendApiError(event, 400, 'bad_request', 'Nama/Label benda wajib diisi');
		}

		const validEmbeddings = Array.isArray(embeddings)
			? embeddings.filter(isValidObjectEmbedding)
			: [];

		if (validEmbeddings.length === 0) {
			return sendApiError(
				event,
				400,
				'bad_request',
				'Minimal 1 fitur visual benda 64-dimensi yang valid diperlukan untuk training.',
			);
		}

		const cleanLabel = String(label).trim();
		const existing = await ObjectProfile.findOne({ label: cleanLabel });

		if (existing) {
			const merged = [...existing.embeddings, ...validEmbeddings].slice(-12);
			existing.embeddings = merged;
			existing.sampleCount = merged.length;
			if (categoryTag) existing.categoryTag = String(categoryTag).trim();
			if (cocoClassHint !== undefined) existing.cocoClassHint = String(cocoClassHint).trim().toLowerCase();
			if (thumbnailDataUrl) existing.thumbnailDataUrl = thumbnailDataUrl;
			await existing.save();
			return sendSuccess(event, existing, 200);
		}

		const created = await ObjectProfile.create({
			label: cleanLabel,
			categoryTag: categoryTag ? String(categoryTag).trim() : 'Benda / Peralatan',
			cocoClassHint: cocoClassHint ? String(cocoClassHint).trim().toLowerCase() : '',
			embeddings: validEmbeddings.slice(0, 12),
			sampleCount: Math.min(12, validEmbeddings.length),
			thumbnailDataUrl: typeof thumbnailDataUrl === 'string' ? thumbnailDataUrl : '',
		});

		return sendSuccess(event, created, 201);
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menyimpan training model benda',
		);
	}
});
