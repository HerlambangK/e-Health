import { Schema, model, type Document } from 'mongoose';

export interface INetworkInterface extends Document {
	name: string;
	ipAddress: string;
	subnet: string;
	macAddress?: string;
	status: 'active' | 'inactive';
	isApproved: boolean;
	isSystemDetected: boolean;
	scanIntervalMinutes: number;
	lastScanAt?: Date;
	description?: string;
	createdBy?: Schema.Types.ObjectId;
	createdAt: Date;
	updatedAt: Date;
}

const networkInterfaceSchema = new Schema<INetworkInterface>(
	{
		name: {
			type: String,
			required: [true, 'Nama interface / segmen jaringan wajib diisi'],
			trim: true,
		},
		ipAddress: {
			type: String,
			required: [true, 'IP Address gateway/interface wajib diisi'],
			trim: true,
		},
		subnet: {
			type: String,
			required: [true, 'Subnet CIDR wajib diisi'],
			unique: true,
			trim: true,
			index: true,
		},
		macAddress: {
			type: String,
			trim: true,
		},
		status: {
			type: String,
			enum: ['active', 'inactive'],
			default: 'active',
			index: true,
		},
		isApproved: {
			type: Boolean,
			default: false,
			index: true,
		},
		isSystemDetected: {
			type: Boolean,
			default: false,
		},
		scanIntervalMinutes: {
			type: Number,
			default: 0,
			min: 0,
		},
		lastScanAt: {
			type: Date,
		},
		description: {
			type: String,
			trim: true,
		},
		createdBy: {
			type: Schema.Types.ObjectId,
			ref: 'User',
		},
	},
	{
		timestamps: true,
		collection: 'network_interfaces',
	},
);

networkInterfaceSchema.index({ status: 1, isApproved: 1 });

export default model<INetworkInterface>(
	'NetworkInterface',
	networkInterfaceSchema,
);
