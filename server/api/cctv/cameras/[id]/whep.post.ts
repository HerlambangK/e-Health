import { readRawBody, setHeader, setResponseStatus } from 'h3';
import {
	ensureMediaMtxPath,
	getAuthorizedCameraStreamSource,
	getStreamingGatewayCapabilities,
} from '~/server/services/network/rtsp-streaming-gateway.service';
import { sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		if (!id) {
			return sendApiError(event, 400, 'bad_request', 'ID kamera wajib diisi');
		}

		const { authenticatedUrl } = await getAuthorizedCameraStreamSource(id);
		const caps = await getStreamingGatewayCapabilities();
		if (!caps.mediamtxAvailable) {
			return sendApiError(
				event,
				503,
				'gateway_unavailable',
				'MediaMTX WebRTC gateway tidak aktif',
			);
		}

		const pathName = await ensureMediaMtxPath(
			id,
			authenticatedUrl,
			caps.mediamtxApiUrl,
		);
		const sdpOffer = await readRawBody(event, 'utf8');

		const whepRes = await fetch(
			`${caps.mediamtxWhepBase}/${encodeURIComponent(pathName)}/whep`,
			{
				method: 'POST',
				headers: {
					'Content-Type': 'application/sdp',
				},
				body: sdpOffer || '',
			},
		);

		const sdpAnswer = await whepRes.text();
		setResponseStatus(event, whepRes.status);
		setHeader(
			event,
			'Content-Type',
			whepRes.headers.get('content-type') || 'application/sdp',
		);
		return sdpAnswer;
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'whep_error',
			err?.message || 'Gagal negosiasi WebRTC WHEP',
		);
	}
});
