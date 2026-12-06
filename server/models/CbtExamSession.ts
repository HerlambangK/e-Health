import { Schema, model, type Document } from 'mongoose';
import type { CbtAnswerRecord, SessionScorecardResult, TimerMode } from '~/server/utils/cbt-engine';

export interface ICbtExamSession extends Document {
	packageId: Schema.Types.ObjectId;
	packageTitle: string;
	program: string;
	timerMode: TimerMode;
	userId: string;
	userEmail: string;
	userName: string;
	status: 'IN_PROGRESS' | 'COMPLETED' | 'AUTO_SUBMITTED';
	isSmartRetry: boolean;
	parentSessionId?: Schema.Types.ObjectId;
	tabToken: string;
	questionIds: Schema.Types.ObjectId[];
	answers: Record<string, CbtAnswerRecord>;
	currentQuestionIndex: number;
	antiCheatViolations: number;
	violationLogs: Array<{ reason: string; at: Date }>;
	startedAt: Date;
	serverExpiresAt: Date;
	submittedAt?: Date;
	durationUsedSec: number;
	scorecard?: SessionScorecardResult;
	createdAt: Date;
	updatedAt: Date;
}

const cbtExamSessionSchema = new Schema<ICbtExamSession>(
	{
		packageId: {
			type: Schema.Types.ObjectId,
			ref: 'CbtPackage',
			required: true,
			index: true,
		},
		packageTitle: { type: String, required: true },
		program: { type: String, default: 'SKD CPNS' },
		timerMode: {
			type: String,
			enum: ['GLOBAL_POOL', 'SECTION_LOCKED', 'RAPID_INTERVAL', 'FIXED_DURATION'],
			default: 'GLOBAL_POOL',
		},
		userId: { type: String, required: true, index: true },
		userEmail: { type: String, required: true },
		userName: { type: String, required: true },
		status: {
			type: String,
			enum: ['IN_PROGRESS', 'COMPLETED', 'AUTO_SUBMITTED'],
			default: 'IN_PROGRESS',
			index: true,
		},
		isSmartRetry: { type: Boolean, default: false },
		parentSessionId: { type: Schema.Types.ObjectId, ref: 'CbtExamSession' },
		tabToken: { type: String, required: true },
		questionIds: [{ type: Schema.Types.ObjectId, ref: 'CbtQuestion' }],
		answers: { type: Schema.Types.Mixed, default: {} },
		currentQuestionIndex: { type: Number, default: 0 },
		antiCheatViolations: { type: Number, default: 0 },
		violationLogs: {
			type: [
				new Schema(
					{
						reason: { type: String, required: true },
						at: { type: Date, default: Date.now },
					},
					{ _id: false },
				),
			],
			default: [],
		},
		startedAt: { type: Date, required: true, default: Date.now },
		serverExpiresAt: { type: Date, required: true },
		submittedAt: { type: Date },
		durationUsedSec: { type: Number, default: 0 },
		scorecard: { type: Schema.Types.Mixed },
	},
	{
		timestamps: true,
		collection: 'cbt_exam_sessions',
	},
);

cbtExamSessionSchema.index({ packageId: 1, status: 1, 'scorecard.totalScore': -1 });

export default model<ICbtExamSession>('CbtExamSession', cbtExamSessionSchema);
