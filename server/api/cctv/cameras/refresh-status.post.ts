import { refreshAllCctvStatuses } from '~/server/services/network/device-status-monitor.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const updates = await refreshAllCctvStatuses();
		return sendSuccess(event, {
			checkedCount: updates.length,
			updates,
		});
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memperbarui status CCTV',
		);
	}
});
