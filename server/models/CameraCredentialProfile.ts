import { Schema, model, type Document } from 'mongoose';
import type { EncryptedPayload } from '~/server/utils/network-security';

export interface ICameraCredentialProfile extends Document {
	label: string;
	vendorScope?: string;
	subnetScope?: string;
	usernameEncrypted: EncryptedPayload;
	passwordEncrypted: EncryptedPayload;
	priority: number;
	isActive: boolean;
	lastUsedAt?: Date;
	createdBy?: Schema.Types.ObjectId;
	createdAt: Date;
	updatedAt: Date;
}

const encryptedPayloadSchema = new Schema(
	{
		ciphertext: { type: String, required: true },
		iv: { type: String, required: true },
		authTag: { type: String, required: true },
		keyVersion: { type: String, default: 'v1' },
	},
	{ _id: false },
);

const cameraCredentialProfileSchema = new Schema<ICameraCredentialProfile>(
	{
		label: {
			type: String,
			required: [true, 'Label profil kredensial wajib diisi'],
			trim: true,
		},
		vendorScope: {
			type: String,
			trim: true,
			default: 'all',
		},
		subnetScope: {
			type: String,
			trim: true,
			default: 'all',
		},
		usernameEncrypted: {
			type: encryptedPayloadSchema,
			required: true,
			select: false,
		},
		passwordEncrypted: {
			type: encryptedPayloadSchema,
			required: true,
			select: false,
		},
		priority: {
			type: Number,
			default: 1,
		},
		isActive: {
			type: Boolean,
			default: true,
			index: true,
		},
		lastUsedAt: {
			type: Date,
		},
		createdBy: {
			type: Schema.Types.ObjectId,
			ref: 'User',
		},
	},
	{
		timestamps: true,
		collection: 'camera_credential_profiles',
	},
);

export default model<ICameraCredentialProfile>(
	'CameraCredentialProfile',
	cameraCredentialProfileSchema,
);
