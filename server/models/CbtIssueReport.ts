import { Schema, model, type Document } from 'mongoose';

export interface ICbtIssueReport extends Document {
	questionId: Schema.Types.ObjectId;
	sessionId?: Schema.Types.ObjectId;
	reportedByEmail: string;
	category:
		| 'KUNCI_SALAH'
		| 'GAMBAR_TIDAK_JELAS'
		| 'TYPO'
		| 'PEMBAHASAN_KURANG_LENGKAP';
	notes: string;
	status: 'OPEN' | 'REVIEWED' | 'RESOLVED';
	createdAt: Date;
	updatedAt: Date;
}

const cbtIssueReportSchema = new Schema<ICbtIssueReport>(
	{
		questionId: {
			type: Schema.Types.ObjectId,
			ref: 'CbtQuestion',
			required: true,
			index: true,
		},
		sessionId: { type: Schema.Types.ObjectId, ref: 'CbtExamSession' },
		reportedByEmail: { type: String, required: true },
		category: {
			type: String,
			enum: [
				'KUNCI_SALAH',
				'GAMBAR_TIDAK_JELAS',
				'TYPO',
				'PEMBAHASAN_KURANG_LENGKAP',
			],
			required: true,
		},
		notes: { type: String, required: true, trim: true },
		status: {
			type: String,
			enum: ['OPEN', 'REVIEWED', 'RESOLVED'],
			default: 'OPEN',
			index: true,
		},
	},
	{
		timestamps: true,
		collection: 'cbt_issue_reports',
	},
);

export default model<ICbtIssueReport>('CbtIssueReport', cbtIssueReportSchema);
