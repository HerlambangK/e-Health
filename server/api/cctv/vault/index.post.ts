import CameraCredentialProfile from '~/server/models/CameraCredentialProfile';
import { encryptSecret } from '~/server/utils/network-security';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const body = await readBody(event);
		const { label, vendorScope, subnetScope, username, password, priority } =
			body || {};

		if (!label || !username || !password) {
			return sendApiError(
				event,
				400,
				'bad_request',
				'Label, username, dan password resmi kamera wajib diisi',
			);
		}

		const profile = await CameraCredentialProfile.create({
			label: label.trim(),
			vendorScope: (vendorScope || 'all').trim(),
			subnetScope: (subnetScope || 'all').trim(),
			usernameEncrypted: encryptSecret(username.trim()),
			passwordEncrypted: encryptSecret(password),
			priority: Number(priority) || 1,
			isActive: true,
			createdBy: event.context.user?._id || event.context.user?.id,
		});

		await recordNetworkAudit({
			action: 'vault_profile_create',
			event,
			targetType: 'camera',
			targetId: String(profile._id),
			summary: `Menambahkan profil kredensial resmi "${profile.label}" (vendor: ${profile.vendorScope}, subnet: ${profile.subnetScope})`,
			status: 'success',
		});

		const safe = await CameraCredentialProfile.findById(profile._id).lean();
		return sendSuccess(event, safe, 201);
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menyimpan kredensial ke Vault',
		);
	}
});
