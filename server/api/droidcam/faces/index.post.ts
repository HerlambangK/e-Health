import FaceProfile from '~/server/models/FaceProfile';
import { isValidFaceDescriptor } from '~/utils/face-recognition';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const body = await readBody(event);
		const { label, roleTag, descriptors, thumbnailDataUrl } = body || {};

		if (!label || !String(label).trim()) {
			return sendApiError(event, 400, 'bad_request', 'Nama/Label wajah wajib diisi');
		}

		const validDescriptors = Array.isArray(descriptors)
			? descriptors.filter(isValidFaceDescriptor)
			: [];

		if (validDescriptors.length === 0) {
			return sendApiError(
				event,
				400,
				'bad_request',
				'Minimal 1 descriptor wajah 128-dimensi yang valid diperlukan untuk training.',
			);
		}

		const cleanLabel = String(label).trim();
		const existing = await FaceProfile.findOne({ label: cleanLabel });

		if (existing) {
			// Keep enough samples for multi-angle training (depan/kanan/kiri).
			const merged = [...existing.descriptors, ...validDescriptors].slice(-18);
			existing.descriptors = merged;
			existing.sampleCount = merged.length;
			if (roleTag) existing.roleTag = String(roleTag).trim();
			if (thumbnailDataUrl) existing.thumbnailDataUrl = thumbnailDataUrl;
			await existing.save();
			return sendSuccess(event, existing, 200);
		}

		const created = await FaceProfile.create({
			label: cleanLabel,
			roleTag: roleTag ? String(roleTag).trim() : 'Staf / Umum',
			descriptors: validDescriptors.slice(0, 18),
			sampleCount: Math.min(18, validDescriptors.length),
			thumbnailDataUrl: typeof thumbnailDataUrl === 'string' ? thumbnailDataUrl : undefined,
		});

		return sendSuccess(event, created, 201);
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menyimpan training model wajah',
		);
	}
});
