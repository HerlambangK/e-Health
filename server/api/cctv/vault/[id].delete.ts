import CameraCredentialProfile from '~/server/models/CameraCredentialProfile';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const deleted = await CameraCredentialProfile.findByIdAndDelete(id).lean();
		if (!deleted) {
			return sendApiError(event, 404, 'not_found', 'Profil Vault tidak ditemukan');
		}

		await recordNetworkAudit({
			action: 'vault_profile_delete',
			event,
			targetType: 'camera',
			targetId: String(deleted._id),
			summary: `Menghapus profil kredensial "${deleted.label}" dari Credential Vault`,
			status: 'success',
		});

		return sendSuccess(event, { deletedId: id });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menghapus profil Vault',
		);
	}
});
