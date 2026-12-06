import CameraCredentialProfile from '~/server/models/CameraCredentialProfile';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		// Encrypted credentials remain hidden (select: false)
		const profiles = await CameraCredentialProfile.find()
			.sort({ priority: 1, createdAt: -1 })
			.lean();
		return sendSuccess(event, { profiles });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat Credential Vault',
		);
	}
});
