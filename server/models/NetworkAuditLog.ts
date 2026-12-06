import { Schema, model, type Document } from 'mongoose';

export interface INetworkAuditLog extends Document {
	action: string;
	actorId?: Schema.Types.ObjectId;
	actorEmail?: string;
	actorRole?: string;
	targetType: 'subnet' | 'scan' | 'device' | 'camera' | 'agent';
	targetId?: string;
	targetIp?: string;
	summary: string;
	status: 'success' | 'denied' | 'failed';
	clientIp?: string;
	metadata?: Record<string, any>;
	createdAt: Date;
}

const networkAuditLogSchema = new Schema<INetworkAuditLog>(
	{
		action: {
			type: String,
			required: true,
			trim: true,
			index: true,
		},
		actorId: {
			type: Schema.Types.ObjectId,
			ref: 'User',
			index: true,
		},
		actorEmail: {
			type: String,
			trim: true,
		},
		actorRole: {
			type: String,
			trim: true,
		},
		targetType: {
			type: String,
			enum: ['subnet', 'scan', 'device', 'camera', 'agent'],
			required: true,
			index: true,
		},
		targetId: {
			type: String,
			trim: true,
		},
		targetIp: {
			type: String,
			trim: true,
			index: true,
		},
		summary: {
			type: String,
			required: true,
			trim: true,
		},
		status: {
			type: String,
			enum: ['success', 'denied', 'failed'],
			default: 'success',
			index: true,
		},
		clientIp: {
			type: String,
			trim: true,
		},
		metadata: {
			type: Schema.Types.Mixed,
			default: {},
		},
	},
	{
		timestamps: { createdAt: true, updatedAt: false },
		collection: 'network_audit_logs',
	},
);

networkAuditLogSchema.index({ createdAt: -1 });

export default model<INetworkAuditLog>(
	'NetworkAuditLog',
	networkAuditLogSchema,
);
