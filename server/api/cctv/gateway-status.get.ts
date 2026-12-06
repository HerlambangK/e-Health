import { getStreamingGatewayCapabilities } from '~/server/services/network/rtsp-streaming-gateway.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const capabilities = await getStreamingGatewayCapabilities();
		return sendSuccess(event, capabilities);
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memeriksa status gateway streaming',
		);
	}
});
