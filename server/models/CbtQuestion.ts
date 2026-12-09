import { Schema, model, type Document } from 'mongoose';
import type { QuestionType, SubtestCategory } from '~/server/utils/cbt-engine';

export interface ICbtQuestion extends Document {
	program: string;
	subtest: SubtestCategory;
	topic: string;
	questionType: QuestionType;
	parentPassageId?: Schema.Types.ObjectId;
	passageText?: string;
	stem: string;
	stemSvg?: string;
	options: Array<{ id: string; text: string; svg?: string }>;
	correctOptionId?: string;
	optionWeights?: Record<string, number>;
	optionRationale?: Record<string, string>;
	kraepelinColumns?: Array<{
		columnIndex: number;
		digits: number[];
		expectedUnits: number[];
	}>;
	drawingStimulusConfig?: {
		preset: 'wartegg_8' | 'tree_person' | 'free_sketch';
		boxes?: Array<{ id: number; promptHint: string; seedType: string }>;
	};
	explanationBlocks?: {
		mainExplanation?: string;
		distractorNote?: string;
		quickTrick?: string;
		referenceLabel?: string;
	};
	materialId?: Schema.Types.ObjectId;
	difficulty: 'EASY' | 'MEDIUM' | 'HARD';
	pointsCorrect: number;
	pointsWrong: number;
	status: 'DRAFT_STAGING' | 'IN_REVIEW' | 'PUBLISHED' | 'ARCHIVED';
	sourceFileHash?: string;
	sourceFileName?: string;
	questionNumber?: number;
	createdAt: Date;
	updatedAt: Date;
}

const cbtQuestionSchema = new Schema<ICbtQuestion>(
	{
		program: { type: String, default: 'SKD CPNS', trim: true, index: true },
		subtest: {
			type: String,
			enum: ['TWK', 'TIU', 'TKP', 'ENGLISH', 'PSIKOTES', 'BIDANG'],
			required: true,
			index: true,
		},
		topic: { type: String, required: true, trim: true, index: true },
		questionType: {
			type: String,
			enum: [
				'MCQ_SINGLE',
				'MCQ_WEIGHTED',
				'PASSAGE_GROUP',
				'KRAEPELIN_COLUMN',
				'DRAWING_CANVAS',
			],
			required: true,
			index: true,
		},
		parentPassageId: { type: Schema.Types.ObjectId, ref: 'CbtQuestion' },
		passageText: { type: String },
		stem: { type: String, required: true },
		stemSvg: { type: String },
		options: {
			type: [
				new Schema(
					{
						id: { type: String, required: true },
						text: { type: String, required: true },
						svg: { type: String },
					},
					{ _id: false },
				),
			],
			default: [],
		},
		correctOptionId: { type: String },
		optionWeights: { type: Schema.Types.Mixed },
		optionRationale: { type: Schema.Types.Mixed },
		kraepelinColumns: { type: [Schema.Types.Mixed], default: [] },
		drawingStimulusConfig: { type: Schema.Types.Mixed },
		explanationBlocks: {
			type: new Schema(
				{
					mainExplanation: String,
					distractorNote: String,
					quickTrick: String,
					referenceLabel: String,
				},
				{ _id: false },
			),
		},
		materialId: { type: Schema.Types.ObjectId, ref: 'CbtMaterial' },
		difficulty: {
			type: String,
			enum: ['EASY', 'MEDIUM', 'HARD'],
			default: 'MEDIUM',
		},
		pointsCorrect: { type: Number, default: 5 },
		pointsWrong: { type: Number, default: 0 },
		status: {
			type: String,
			enum: ['DRAFT_STAGING', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED'],
			default: 'PUBLISHED',
			index: true,
		},
		sourceFileHash: { type: String, index: true },
		sourceFileName: { type: String },
		questionNumber: { type: Number },
	},
	{
		timestamps: true,
		collection: 'cbt_questions',
	},
);

cbtQuestionSchema.index({ program: 1, subtest: 1, status: 1 });

export default model<ICbtQuestion>('CbtQuestion', cbtQuestionSchema);
