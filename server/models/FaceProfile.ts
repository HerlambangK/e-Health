import { Schema, model, type Document } from 'mongoose';

export interface IFaceProfile extends Document {
	label: string;
	roleTag?: string;
	descriptors: number[][];
	sampleCount: number;
	thumbnailDataUrl?: string;
	lastMatchedAt?: Date;
	createdAt: Date;
	updatedAt: Date;
}

const faceProfileSchema = new Schema<IFaceProfile>(
	{
		label: {
			type: String,
			required: [true, 'Nama/Label wajah wajib diisi'],
			trim: true,
			index: true,
		},
		roleTag: {
			type: String,
			default: 'Staf / Umum',
			trim: true,
		},
		descriptors: {
			type: [[Number]],
			required: true,
			validate: {
				validator: (arr: number[][]) =>
					Array.isArray(arr) &&
					arr.length > 0 &&
					arr.every((d) => Array.isArray(d) && d.length === 128),
				message: 'Setiap descriptor wajah harus berupa vektor 128-dimensi.',
			},
		},
		sampleCount: {
			type: Number,
			default: 1,
		},
		thumbnailDataUrl: {
			type: String,
		},
		lastMatchedAt: {
			type: Date,
		},
	},
	{
		timestamps: true,
		collection: 'face_profiles',
	},
);

export default model<IFaceProfile>('FaceProfile', faceProfileSchema);
