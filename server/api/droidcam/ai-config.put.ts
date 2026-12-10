import AiModelSetting from '~/server/models/AiModelSetting';
import { normalizeRole } from '~/utils/permissions';
import { sendSuccess, sendApiError } from '~/server/utils/response';
import { getServerSession } from '#auth';

export default defineEventHandler(async (event) => {
	try {
		const session = await getServerSession(event);
		if (!session) {
			return sendApiError(event, 401, 'unauthorized', 'Unauthorized');
		}
		if (normalizeRole(session.user?.role) !== 'admin') {
			return sendApiError(event, 403, 'forbidden', 'Hanya Admin yang dapat mengubah konfigurasi model AI');
		}

		const body = await readBody(event);
		const update = {
			faceThreshold: Math.min(0.8, Math.max(0.3, Number(body?.faceThreshold) || 0.5)),
			detectorInputSize: [224, 320, 416].includes(Number(body?.detectorInputSize))
				? Number(body?.detectorInputSize)
				: 416,
			minScore: Math.min(0.9, Math.max(0.2, Number(body?.minScore) || 0.55)),
			cocoScoreThreshold: Math.min(0.9, Math.max(0.2, Number(body?.cocoScoreThreshold) || 0.55)),
			faceDetectorEngine: body?.faceDetectorEngine === 'tiny_face' ? 'tiny_face' : 'ssd_mobilenetv1',
			cocoModelBase: body?.cocoModelBase === 'lite_mobilenet_v2' ? 'lite_mobilenet_v2' : 'mobilenet_v2',
			excludePersonInObjectMode: body?.excludePersonInObjectMode !== false,
			objectThreshold: Math.min(0.98, Math.max(0.5, Number(body?.objectThreshold) || 0.78)),
			ocrMinConfidence: Math.min(95, Math.max(20, Number(body?.ocrMinConfidence) || 58)),
			ocrIntervalMs: Math.min(10000, Math.max(500, Number(body?.ocrIntervalMs) || 1200)),
			ocrLanguages: (() => {
				const allowed = ['eng', 'ind'];
				const langs = String(body?.ocrLanguages || 'eng+ind')
					.split('+')
					.map((s) => s.trim().toLowerCase())
					.filter((s) => allowed.includes(s));
				return langs.length ? [...new Set(langs)].join('+') : 'eng+ind';
			})(),
			absenceTimeoutMs: Math.min(30000, Math.max(1000, Number(body?.absenceTimeoutMs) || 2500)),
			customModelLabel: String(
				body?.customModelLabel ||
					'SSD MobileNetV1 + 68-Landmark + COCO-SSD MobileNetV2 + Tesseract OCR',
			).trim(),
			customModelNotes: String(body?.customModelNotes || '').trim(),
		};

		const saved = await AiModelSetting.findOneAndUpdate(
			{ key: 'default' },
			{ $set: update },
			{ upsert: true, new: true },
		).lean();

		return sendSuccess(event, saved);
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menyimpan konfigurasi model AI',
		);
	}
});
