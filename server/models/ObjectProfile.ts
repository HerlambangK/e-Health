import { Schema, model, type Document } from 'mongoose';

export interface IObjectProfile extends Document {
	label: string;
	categoryTag: string;
	cocoClassHint: string;
	embeddings: number[][];
	sampleCount: number;
	thumbnailDataUrl?: string;
	createdAt: Date;
	updatedAt: Date;
}

const objectProfileSchema = new Schema<IObjectProfile>(
	{
		label: { type: String, required: true, trim: true, unique: true },
		categoryTag: { type: String, default: 'Benda / Peralatan', trim: true },
		cocoClassHint: { type: String, default: '', trim: true },
		embeddings: {
			type: [[Number]],
			required: true,
			validate: {
				validator: (arr: number[][]) => Array.isArray(arr) && arr.length > 0 && arr.length <= 15,
				message: 'Minimal 1 dan maksimal 15 sampel fitur visual per benda',
			},
		},
		sampleCount: { type: Number, default: 1 },
		thumbnailDataUrl: { type: String, default: '' },
	},
	{
		timestamps: true,
		collection: 'object_profiles',
	},
);

export default model<IObjectProfile>('ObjectProfile', objectProfileSchema);
