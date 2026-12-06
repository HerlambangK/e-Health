import { Schema, model, type Document } from 'mongoose';

export interface ISecurityFinding {
	code: string;
	title: string;
	severity: 'Critical' | 'High' | 'Medium' | 'Low' | 'Informational';
	description: string;
	remediation: string;
}

export interface ISecurityAssessment {
	overallSeverity: 'Critical' | 'High' | 'Medium' | 'Low' | 'Informational';
	findings: ISecurityFinding[];
	assessedAt: Date;
}

export interface IOpenService {
	port: number;
	protocol: 'tcp' | 'udp';
	service: string;
	banner?: string;
}

export interface INetworkDevice extends Document {
	ipAddress: string;
	macAddress?: string;
	hostname?: string;
	vendor: string;
	deviceType:
		| 'cctv'
		| 'router'
		| 'server'
		| 'workstation'
		| 'iot'
		| 'printer'
		| 'unknown';
	deviceRole?: 'camera' | 'nvr' | 'dvr' | 'unknown';
	detectedChannels?: number;
	confidenceLevel:
		| 'Confirmed Camera'
		| 'Probable Camera'
		| 'Possible Camera'
		| 'Unknown Device';
	status: 'online' | 'offline' | 'connecting' | 'unknown';
	subnet?: string;
	openServices: IOpenService[];
	latencyMs?: number;
	cctvScore: number;
	cctvIndicators: string[];
	onvifSupported: boolean;
	onvifEndpoint?: string;
	rtspSupported: boolean;
	manufacturer?: string;
	modelName?: string;
	firmwareVersion?: string;
	securityAssessment?: ISecurityAssessment;
	lastScanId?: Schema.Types.ObjectId;
	lastSeen: Date;
	metadata?: Record<string, any>;
	createdAt: Date;
	updatedAt: Date;
}

const openServiceSchema = new Schema<IOpenService>(
	{
		port: { type: Number, required: true },
		protocol: { type: String, enum: ['tcp', 'udp'], default: 'tcp' },
		service: { type: String, required: true },
		banner: { type: String },
	},
	{ _id: false },
);

const securityFindingSchema = new Schema<ISecurityFinding>(
	{
		code: { type: String, required: true },
		title: { type: String, required: true },
		severity: {
			type: String,
			enum: ['Critical', 'High', 'Medium', 'Low', 'Informational'],
			default: 'Informational',
		},
		description: { type: String, required: true },
		remediation: { type: String, required: true },
	},
	{ _id: false },
);

const networkDeviceSchema = new Schema<INetworkDevice>(
	{
		ipAddress: {
			type: String,
			required: [true, 'IP Address wajib diisi'],
			unique: true,
			trim: true,
			index: true,
		},
		macAddress: {
			type: String,
			trim: true,
			index: true,
		},
		hostname: {
			type: String,
			trim: true,
		},
		vendor: {
			type: String,
			default: 'Unknown',
			trim: true,
			index: true,
		},
		deviceType: {
			type: String,
			enum: [
				'cctv',
				'router',
				'server',
				'workstation',
				'iot',
				'printer',
				'unknown',
			],
			default: 'unknown',
			index: true,
		},
		deviceRole: {
			type: String,
			enum: ['camera', 'nvr', 'dvr', 'unknown'],
			default: 'unknown',
			index: true,
		},
		detectedChannels: {
			type: Number,
		},
		confidenceLevel: {
			type: String,
			enum: [
				'Confirmed Camera',
				'Probable Camera',
				'Possible Camera',
				'Unknown Device',
			],
			default: 'Unknown Device',
			index: true,
		},
		status: {
			type: String,
			enum: ['online', 'offline', 'connecting', 'unknown'],
			default: 'unknown',
			index: true,
		},
		subnet: {
			type: String,
			trim: true,
			index: true,
		},
		openServices: {
			type: [openServiceSchema],
			default: [],
		},
		latencyMs: {
			type: Number,
		},
		cctvScore: {
			type: Number,
			default: 0,
			min: 0,
			max: 100,
		},
		cctvIndicators: {
			type: [String],
			default: [],
		},
		onvifSupported: {
			type: Boolean,
			default: false,
		},
		onvifEndpoint: {
			type: String,
			trim: true,
		},
		rtspSupported: {
			type: Boolean,
			default: false,
		},
		manufacturer: {
			type: String,
			trim: true,
		},
		modelName: {
			type: String,
			trim: true,
		},
		firmwareVersion: {
			type: String,
			trim: true,
		},
		securityAssessment: {
			type: new Schema(
				{
					overallSeverity: {
						type: String,
						enum: ['Critical', 'High', 'Medium', 'Low', 'Informational'],
						default: 'Informational',
					},
					findings: { type: [securityFindingSchema], default: [] },
					assessedAt: { type: Date },
				},
				{ _id: false },
			),
		},
		lastScanId: {
			type: Schema.Types.ObjectId,
			ref: 'NetworkScan',
		},
		lastSeen: {
			type: Date,
			default: Date.now,
			index: true,
		},
		metadata: {
			type: Schema.Types.Mixed,
			default: {},
		},
	},
	{
		timestamps: true,
		collection: 'network_devices',
	},
);

networkDeviceSchema.index({ status: 1, deviceType: 1, lastSeen: -1 });
networkDeviceSchema.index({ subnet: 1, deviceType: 1 });

export default model<INetworkDevice>('NetworkDevice', networkDeviceSchema);
