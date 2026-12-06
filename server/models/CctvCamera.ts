import { Schema, model, type Document } from 'mongoose';
import type { EncryptedPayload } from '~/server/utils/network-security';
import type { ISecurityAssessment } from './NetworkDevice';

export interface IStreamProfile {
	name: string;
	token: string;
	streamRole?: 'main' | 'sub';
	resolution?: string;
	encoding?: string;
	rtspPath?: string;
}

export interface ICctvCredentialsRef {
	usernameEncrypted?: EncryptedPayload;
	passwordEncrypted?: EncryptedPayload;
}

export interface IConnectionTestResult {
	success: boolean;
	message: string;
	latencyMs?: number;
	codec?: string;
	resolution?: string;
	checkedAt: Date;
}

export interface ICctvCamera extends Document {
	deviceId?: Schema.Types.ObjectId;
	cameraName: string;
	ipAddress: string;
	deviceRole?: 'camera' | 'nvr' | 'dvr';
	channelNumber: number;
	port: number;
	httpPort: number;
	macAddress?: string;
	manufacturer: string;
	modelName: string;
	firmwareVersion?: string;
	protocol: 'rtsp' | 'onvif' | 'http_mjpeg' | 'hls';
	streamPath: string;
	rtspDisplayUrl: string;
	rtspUrlEncrypted?: EncryptedPayload;
	credentialsReference?: ICctvCredentialsRef;
	hasCredentials: boolean;
	onvifSupported: boolean;
	onvifEndpoint?: string;
	rtspSupported: boolean;
	detectedPorts: number[];
	streamProfiles: IStreamProfile[];
	selectedProfile?: string;
	resolution?: string;
	codec?: string;
	mainStreamUrlDisplay?: string;
	subStreamUrlDisplay?: string;
	authState:
		| 'authenticated'
		| 'open_unauthenticated'
		| 'authentication_required'
		| 'authentication_failed'
		| 'protocol_unavailable';
	diagnosticCode:
		| 'ok'
		| 'ip_unreachable'
		| 'port_unavailable'
		| 'onvif_unsupported'
		| 'rtsp_unsupported'
		| 'authentication_required'
		| 'authentication_failed'
		| 'stream_profile_unavailable'
		| 'codec_unsupported'
		| 'gateway_error'
		| 'network_timeout';
	securityAssessment?: ISecurityAssessment;
	status: 'online' | 'offline' | 'connecting' | 'unknown';
	monitoringEnabled: boolean;
	discoveryMethod: 'auto' | 'manual' | 'agent';
	location?: string;
	lastTestResult?: IConnectionTestResult;
	lastSuccessfulConnection?: Date;
	lastSeen?: Date;
	notes?: string;
	createdBy?: Schema.Types.ObjectId;
	createdAt: Date;
	updatedAt: Date;
}

const encryptedPayloadSchema = new Schema(
	{
		ciphertext: { type: String },
		iv: { type: String },
		authTag: { type: String },
		keyVersion: { type: String, default: 'v1' },
	},
	{ _id: false },
);

const streamProfileSchema = new Schema<IStreamProfile>(
	{
		name: { type: String, required: true },
		token: { type: String, required: true },
		streamRole: { type: String, enum: ['main', 'sub'] },
		resolution: { type: String },
		encoding: { type: String },
		rtspPath: { type: String },
	},
	{ _id: false },
);

const cctvCameraSchema = new Schema<ICctvCamera>(
	{
		deviceId: {
			type: Schema.Types.ObjectId,
			ref: 'NetworkDevice',
			index: true,
		},
		cameraName: {
			type: String,
			required: [true, 'Nama kamera wajib diisi'],
			trim: true,
		},
		ipAddress: {
			type: String,
			required: [true, 'IP Address kamera wajib diisi'],
			trim: true,
			index: true,
		},
		deviceRole: {
			type: String,
			enum: ['camera', 'nvr', 'dvr'],
			default: 'camera',
		},
		channelNumber: {
			type: Number,
			default: 1,
			min: 1,
		},
		port: {
			type: Number,
			default: 554,
		},
		httpPort: {
			type: Number,
			default: 80,
		},
		macAddress: {
			type: String,
			trim: true,
		},
		manufacturer: {
			type: String,
			default: 'Unknown',
			trim: true,
			index: true,
		},
		modelName: {
			type: String,
			default: 'Generic IP Camera',
			trim: true,
		},
		firmwareVersion: {
			type: String,
			trim: true,
		},
		protocol: {
			type: String,
			enum: ['rtsp', 'onvif', 'http_mjpeg', 'hls'],
			default: 'rtsp',
		},
		streamPath: {
			type: String,
			default: '/stream1',
			trim: true,
		},
		rtspDisplayUrl: {
			type: String,
			default: '',
			trim: true,
		},
		rtspUrlEncrypted: {
			type: encryptedPayloadSchema,
			select: false,
		},
		credentialsReference: {
			type: new Schema(
				{
					usernameEncrypted: encryptedPayloadSchema,
					passwordEncrypted: encryptedPayloadSchema,
				},
				{ _id: false },
			),
			select: false,
		},
		hasCredentials: {
			type: Boolean,
			default: false,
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
			default: true,
		},
		detectedPorts: {
			type: [Number],
			default: [],
		},
		streamProfiles: {
			type: [streamProfileSchema],
			default: [],
		},
		selectedProfile: {
			type: String,
			trim: true,
		},
		resolution: {
			type: String,
			trim: true,
		},
		codec: {
			type: String,
			trim: true,
		},
		mainStreamUrlDisplay: {
			type: String,
			trim: true,
		},
		subStreamUrlDisplay: {
			type: String,
			trim: true,
		},
		authState: {
			type: String,
			enum: [
				'authenticated',
				'open_unauthenticated',
				'authentication_required',
				'authentication_failed',
				'protocol_unavailable',
			],
			default: 'authentication_required',
		},
		diagnosticCode: {
			type: String,
			enum: [
				'ok',
				'ip_unreachable',
				'port_unavailable',
				'onvif_unsupported',
				'rtsp_unsupported',
				'authentication_required',
				'authentication_failed',
				'stream_profile_unavailable',
				'codec_unsupported',
				'gateway_error',
				'network_timeout',
			],
			default: 'ok',
		},
		securityAssessment: {
			type: Schema.Types.Mixed,
		},
		status: {
			type: String,
			enum: ['online', 'offline', 'connecting', 'unknown'],
			default: 'unknown',
			index: true,
		},
		monitoringEnabled: {
			type: Boolean,
			default: false,
			index: true,
		},
		discoveryMethod: {
			type: String,
			enum: ['auto', 'manual', 'agent'],
			default: 'manual',
		},
		location: {
			type: String,
			trim: true,
		},
		lastTestResult: {
			type: new Schema(
				{
					success: Boolean,
					message: String,
					latencyMs: Number,
					codec: String,
					resolution: String,
					checkedAt: Date,
				},
				{ _id: false },
			),
		},
		lastSuccessfulConnection: {
			type: Date,
		},
		lastSeen: {
			type: Date,
		},
		notes: {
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
		collection: 'cctv_cameras',
	},
);

cctvCameraSchema.index({ ipAddress: 1, channelNumber: 1 }, { unique: true });
cctvCameraSchema.index({ monitoringEnabled: 1, status: 1 });

export default model<ICctvCamera>('CctvCamera', cctvCameraSchema);
