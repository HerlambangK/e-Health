import { Schema, model, type Document } from 'mongoose';

export interface INetworkAgent extends Document {
	name: string;
	agentId: string;
	tokenHash: string;
	tokenPrefix: string;
	approvedSubnets: string[];
	status: 'online' | 'offline';
	lastSeen?: Date;
	hostIp?: string;
	version?: string;
	isActive: boolean;
	createdBy?: Schema.Types.ObjectId;
	createdAt: Date;
	updatedAt: Date;
}

const networkAgentSchema = new Schema<INetworkAgent>(
	{
		name: {
			type: String,
			required: true,
			trim: true,
		},
		agentId: {
			type: String,
			required: true,
			unique: true,
			trim: true,
			index: true,
		},
		tokenHash: {
			type: String,
			required: true,
			select: false,
		},
		tokenPrefix: {
			type: String,
			required: true,
		},
		approvedSubnets: {
			type: [String],
			default: [],
		},
		status: {
			type: String,
			enum: ['online', 'offline'],
			default: 'offline',
		},
		lastSeen: {
			type: Date,
		},
		hostIp: {
			type: String,
			trim: true,
		},
		version: {
			type: String,
			default: '1.0.0',
		},
		isActive: {
			type: Boolean,
			default: true,
		},
		createdBy: {
			type: Schema.Types.ObjectId,
			ref: 'User',
		},
	},
	{
		timestamps: true,
		collection: 'network_agents',
	},
);

export default model<INetworkAgent>('NetworkAgent', networkAgentSchema);
