import { Schema, model, type Document } from 'mongoose';
import type { ArchiveDocumentClass, SubtestCategory } from '~/server/utils/cbt-engine';

export interface ICbtStagingDocument extends Document {
	fileName: string;
	fileSizeBytes: number;
	fileHash: string;
	classification: ArchiveDocumentClass;
	subtest: SubtestCategory;
	topic: string;
	pairKey?: string;
	pairedWithFileName?: string;
	isDuplicate: boolean;
	duplicateOfFileName?: string;
	stagingStatus: 'DRAFT_STAGING' | 'PUBLISHED' | 'DUPLICATE_SKIPPED';
	pageCount: number;
	extractedCount: number;
	sampleDrafts: Array<{
		questionNumber: number;
		stem: string;
		options: Array<{ id: string; text: string }>;
		correctOptionId?: string;
		mainExplanation?: string;
	}>;
	createdAt: Date;
	updatedAt: Date;
}

const cbtStagingDocumentSchema = new Schema<ICbtStagingDocument>(
	{
		fileName: { type: String, required: true, trim: true, unique: true },
		fileSizeBytes: { type: Number, required: true },
		fileHash: { type: String, required: true, index: true },
		classification: {
			type: String,
			enum: ['BANK_SOAL', 'PEMBAHASAN', 'PUSTAKA_MATERI', 'REGULASI', 'PSIKOTES_LANJUTAN'],
			required: true,
		},
		subtest: {
			type: String,
			enum: ['TWK', 'TIU', 'TKP', 'ENGLISH', 'PSIKOTES', 'BIDANG'],
			default: 'TWK',
		},
		topic: { type: String, required: true },
		pairKey: { type: String },
		pairedWithFileName: { type: String },
		isDuplicate: { type: Boolean, default: false, index: true },
		duplicateOfFileName: { type: String },
		stagingStatus: {
			type: String,
			enum: ['DRAFT_STAGING', 'PUBLISHED', 'DUPLICATE_SKIPPED'],
			default: 'DRAFT_STAGING',
			index: true,
		},
		pageCount: { type: Number, default: 0 },
		extractedCount: { type: Number, default: 0 },
		sampleDrafts: { type: [Schema.Types.Mixed], default: [] },
	},
	{
		timestamps: true,
		collection: 'cbt_staging_documents',
	},
);

export default model<ICbtStagingDocument>('CbtStagingDocument', cbtStagingDocumentSchema);
