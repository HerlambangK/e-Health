import { Schema, model, type Document } from 'mongoose';

export interface ICbtMaterial extends Document {
	title: string;
	category: 'TWK' | 'TIU' | 'TKP' | 'ENGLISH' | 'PSIKOTES' | 'BIDANG';
	topic: string;
	docType: 'MATERIAL' | 'REGULATION' | 'VOCABULARY';
	fileHash: string;
	fileName: string;
	fileSizeBytes: number;
	pageCount: number;
	contentSummary: string;
	keyPoints: string[];
	extractedExcerpt?: string;
	isPublished: boolean;
	createdAt: Date;
	updatedAt: Date;
}

const cbtMaterialSchema = new Schema<ICbtMaterial>(
	{
		title: { type: String, required: true, trim: true },
		category: {
			type: String,
			enum: ['TWK', 'TIU', 'TKP', 'ENGLISH', 'PSIKOTES', 'BIDANG'],
			default: 'TWK',
			index: true,
		},
		topic: { type: String, required: true, trim: true, index: true },
		docType: {
			type: String,
			enum: ['MATERIAL', 'REGULATION', 'VOCABULARY'],
			default: 'MATERIAL',
		},
		fileHash: { type: String, required: true, unique: true, index: true },
		fileName: { type: String, required: true, trim: true },
		fileSizeBytes: { type: Number, default: 0 },
		pageCount: { type: Number, default: 1 },
		contentSummary: { type: String, default: '' },
		keyPoints: { type: [String], default: [] },
		extractedExcerpt: { type: String },
		isPublished: { type: Boolean, default: true, index: true },
	},
	{
		timestamps: true,
		collection: 'cbt_materials',
	},
);

export default model<ICbtMaterial>('CbtMaterial', cbtMaterialSchema);
