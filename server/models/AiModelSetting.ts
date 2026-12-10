import { Schema, model, type Document } from 'mongoose';

export interface IAiModelSetting extends Document {
	key: string;
	faceThreshold: number;
	detectorInputSize: number;
	minScore: number;
	cocoScoreThreshold: number;
	faceDetectorEngine: 'ssd_mobilenetv1' | 'tiny_face';
	cocoModelBase: 'mobilenet_v2' | 'lite_mobilenet_v2';
	excludePersonInObjectMode: boolean;
	objectThreshold: number;
	ocrMinConfidence: number;
	ocrIntervalMs: number;
	ocrLanguages: string;
	absenceTimeoutMs: number;
	dummyObjectsSeeded?: boolean;
	customModelLabel: string;
	customModelNotes?: string;
	updatedAt: Date;
}

const aiModelSettingSchema = new Schema<IAiModelSetting>(
	{
		key: { type: String, default: 'default', unique: true },
		faceThreshold: { type: Number, default: 0.5, min: 0.3, max: 0.8 },
		detectorInputSize: { type: Number, default: 416, enum: [224, 320, 416] },
		minScore: { type: Number, default: 0.55, min: 0.2, max: 0.9 },
		cocoScoreThreshold: { type: Number, default: 0.55, min: 0.2, max: 0.9 },
		faceDetectorEngine: {
			type: String,
			default: 'ssd_mobilenetv1',
			enum: ['ssd_mobilenetv1', 'tiny_face'],
		},
		cocoModelBase: {
			type: String,
			default: 'mobilenet_v2',
			enum: ['mobilenet_v2', 'lite_mobilenet_v2'],
		},
		excludePersonInObjectMode: { type: Boolean, default: true },
		objectThreshold: { type: Number, default: 0.78, min: 0.5, max: 0.98 },
		ocrMinConfidence: { type: Number, default: 58, min: 20, max: 95 },
		ocrIntervalMs: { type: Number, default: 1200, min: 500, max: 10000 },
		ocrLanguages: { type: String, default: 'eng+ind', trim: true },
		absenceTimeoutMs: { type: Number, default: 2500, min: 1000, max: 30000 },
		dummyObjectsSeeded: { type: Boolean, default: false },
		customModelLabel: {
			type: String,
			default: 'SSD MobileNetV1 + 68-Landmark + COCO-SSD MobileNetV2 + Tesseract OCR',
		},
		customModelNotes: { type: String, default: '' },
	},
	{
		timestamps: true,
		collection: 'ai_model_settings',
	},
);

export default model<IAiModelSetting>('AiModelSetting', aiModelSettingSchema);
