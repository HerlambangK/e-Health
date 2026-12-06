import NetworkInterface from '~/server/models/NetworkInterface';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const deleted = await NetworkInterface.findByIdAndDelete(id).lean();
		if (!deleted) {
			return sendApiError(
				event,
				404,
				'not_found',
				'Network interface tidak ditemukan',
			);
		}

		await recordNetworkAudit({
			action: 'subnet_delete',
			event,
			targetType: 'subnet',
			targetId: String(deleted._id),
			summary: `Menghapus subnet ${deleted.subnet}`,
			status: 'success',
		});

		return sendSuccess(event, { deletedId: id });
	} catch (err: any) {
		console.error('[Network Interface Delete Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menghapus subnet',
		);
	}
});
