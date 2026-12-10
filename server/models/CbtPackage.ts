import { Schema, model, type Document } from 'mongoose';
import type { TimerMode } from '~/server/utils/cbt-engine';

export interface ICbtPackage extends Document {
	title: string;
	code: string;
	program: string;
	description: string;
	timerMode: TimerMode;
	durationSeconds: number;
	intervalSeconds?: number;
	sections: Array<{
		name: string;
		subtest: string;
		durationSeconds?: number;
	}>;
	passingGrades: Record<string, number>;
	contentHash?: string;
	questionIds: Schema.Types.ObjectId[];
	antiCheatMaxViolations: number;
	isPublished: boolean;
	createdAt: Date;
	updatedAt: Date;
}

const cbtPackageSchema = new Schema<ICbtPackage>(
	{
		title: { type: String, required: true, trim: true },
		code: { type: String, required: true, unique: true, trim: true },
		program: { type: String, default: 'SKD CPNS', trim: true, index: true },
		description: { type: String, default: '' },
		timerMode: {
			type: String,
			enum: ['GLOBAL_POOL', 'SECTION_LOCKED', 'RAPID_INTERVAL', 'FIXED_DURATION'],
			default: 'GLOBAL_POOL',
		},
		durationSeconds: { type: Number, required: true, default: 6000 },
		intervalSeconds: { type: Number, default: 20 },
		sections: {
			type: [
				new Schema(
					{
						name: { type: String, required: true },
						subtest: { type: String, required: true },
						durationSeconds: { type: Number },
					},
					{ _id: false },
				),
			],
			default: [],
		},
		passingGrades: {
			type: Schema.Types.Mixed,
			default: { TWK: 65, TIU: 80, TKP: 166 },
		},
		contentHash: { type: String, default: '', index: true },
		questionIds: [{ type: Schema.Types.ObjectId, ref: 'CbtQuestion' }],
		antiCheatMaxViolations: { type: Number, default: 3 },
		isPublished: { type: Boolean, default: true, index: true },
	},
	{
		timestamps: true,
		collection: 'cbt_packages',
	},
);

export default model<ICbtPackage>('CbtPackage', cbtPackageSchema);
