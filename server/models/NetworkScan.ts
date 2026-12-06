import { Schema, model, type Document } from 'mongoose';

export interface INetworkScan extends Document {
	subnet: string;
	interfaceName: string;
	scanStatus: 'queued' | 'running' | 'completed' | 'stopped' | 'failed';
	progress: number;
	scannedHosts: number;
	totalHosts: number;
	startedAt: Date;
	completedAt?: Date;
	totalDevices: number;
	onlineDevices: number;
	cctvDetected: number;
	source: 'server' | 'agent';
	agentId?: string;
	errorMessage?: string;
	createdBy?: Schema.Types.ObjectId;
	createdAt: Date;
	updatedAt: Date;
}

const networkScanSchema = new Schema<INetworkScan>(
	{
		subnet: {
			type: String,
			required: true,
			trim: true,
			index: true,
		},
		interfaceName: {
			type: String,
			default: 'default',
			trim: true,
		},
		scanStatus: {
			type: String,
			enum: ['queued', 'running', 'completed', 'stopped', 'failed'],
			default: 'queued',
			index: true,
		},
		progress: {
			type: Number,
			default: 0,
			min: 0,
			max: 100,
		},
		scannedHosts: {
			type: Number,
			default: 0,
		},
		totalHosts: {
			type: Number,
			default: 0,
		},
		startedAt: {
			type: Date,
			default: Date.now,
			index: true,
		},
		completedAt: {
			type: Date,
		},
		totalDevices: {
			type: Number,
			default: 0,
		},
		onlineDevices: {
			type: Number,
			default: 0,
		},
		cctvDetected: {
			type: Number,
			default: 0,
		},
		source: {
			type: String,
			enum: ['server', 'agent'],
			default: 'server',
		},
		agentId: {
			type: String,
			trim: true,
		},
		errorMessage: {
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
		collection: 'network_scans',
	},
);

networkScanSchema.index({ subnet: 1, startedAt: -1 });

export default model<INetworkScan>('NetworkScan', networkScanSchema);
