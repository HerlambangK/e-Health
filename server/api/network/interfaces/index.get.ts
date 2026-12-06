import NetworkInterface from '~/server/models/NetworkInterface';
import {
	detectHostNetworkInterfaces,
	syncHostInterfacesToDb,
} from '~/server/services/network/network-interface.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		await syncHostInterfacesToDb();
		const interfaces = await NetworkInterface.find()
			.sort({ isApproved: -1, createdAt: -1 })
			.lean();
		const osInterfaces = detectHostNetworkInterfaces();

		return sendSuccess(event, {
			interfaces,
			osInterfaces,
		});
	} catch (err: any) {
		console.error('[Network Interfaces GET Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat daftar network interface',
		);
	}
});
