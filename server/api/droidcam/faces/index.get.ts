import AiModelSetting from '~/server/models/AiModelSetting';
import FaceProfile from '~/server/models/FaceProfile';
import ObjectProfile from '~/server/models/ObjectProfile';
import { ensureDummyObjectsSeeded } from '~/server/data/droidcam-dummy-objects';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		await ensureDummyObjectsSeeded(false);
		const [profiles, objectProfiles, config] = await Promise.all([
			FaceProfile.find().sort({ updatedAt: -1 }).lean(),
			ObjectProfile.find().sort({ updatedAt: -1 }).lean(),
			AiModelSetting.findOne({ key: 'default' }).lean(),
		]);
		const defaultConfig = {
			faceThreshold: 0.5,
			detectorInputSize: 416,
			minScore: 0.55,
			cocoScoreThreshold: 0.55,
			faceDetectorEngine: 'ssd_mobilenetv1',
			cocoModelBase: 'mobilenet_v2',
			excludePersonInObjectMode: true,
			objectThreshold: 0.78,
			ocrMinConfidence: 58,
			ocrIntervalMs: 1200,
			ocrLanguages: 'eng+ind',
			absenceTimeoutMs: 2500,
			customModelLabel:
				'SSD MobileNetV1 + 68-Landmark + COCO-SSD MobileNetV2 + Tesseract OCR',
		};
		return sendSuccess(event, {
			profiles,
			objectProfiles,
			config: { ...defaultConfig, ...(config || {}) },
		});
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat daftar model wajah',
		);
	}
});
