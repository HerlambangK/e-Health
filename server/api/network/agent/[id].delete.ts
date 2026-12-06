import NetworkAgent from '~/server/models/NetworkAgent';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const deleted = await NetworkAgent.findByIdAndDelete(id).lean();
		if (!deleted) {
			return sendApiError(event, 404, 'not_found', 'LAN Agent tidak ditemukan');
		}

		await recordNetworkAudit({
			action: 'agent_delete',
			event,
			targetType: 'agent',
			targetId: deleted.agentId,
			summary: `Mencabut & menghapus LAN Agent "${deleted.name}"`,
			status: 'success',
		});

		return sendSuccess(event, { deletedId: id });
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menghapus LAN Agent',
		);
	}
});
