import NetworkInterface from '~/server/models/NetworkInterface';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const body = await readBody(event);
		const updateFields: Record<string, any> = {};

		if (typeof body?.name === 'string') updateFields.name = body.name.trim();
		if (typeof body?.description === 'string')
			updateFields.description = body.description.trim();
		if (body?.status === 'active' || body?.status === 'inactive')
			updateFields.status = body.status;
		if (typeof body?.isApproved === 'boolean')
			updateFields.isApproved = body.isApproved;
		if (typeof body?.scanIntervalMinutes === 'number')
			updateFields.scanIntervalMinutes = Math.max(0, body.scanIntervalMinutes);

		const updated = await NetworkInterface.findByIdAndUpdate(
			id,
			{ $set: updateFields },
			{ new: true },
		).lean();

		if (!updated) {
			return sendApiError(
				event,
				404,
				'not_found',
				'Network interface tidak ditemukan',
			);
		}

		await recordNetworkAudit({
			action: 'subnet_update',
			event,
			targetType: 'subnet',
			targetId: String(updated._id),
			summary: `Memperbarui subnet ${updated.subnet} (approved: ${updated.isApproved}, status: ${updated.status})`,
			status: 'success',
		});

		return sendSuccess(event, updated);
	} catch (err: any) {
		console.error('[Network Interface Update Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memperbarui network interface',
		);
	}
});
