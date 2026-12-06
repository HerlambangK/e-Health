import { sendStream, setHeader } from 'h3';
import { Readable } from 'node:stream';
import { getAuthorizedCameraStreamSource } from '~/server/services/network/rtsp-streaming-gateway.service';
import { sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		if (!id) {
			return sendApiError(event, 400, 'bad_request', 'ID kamera wajib diisi');
		}

		const { baseUrl, username, password } = await getAuthorizedCameraStreamSource(id);
		const headers: Record<string, string> = {};
		if (username) {
			headers['Authorization'] =
				'Basic ' +
				Buffer.from(`${username}:${password || ''}`).toString('base64');
		}

		const upstream = await fetch(baseUrl, { headers });
		if (!upstream.ok || !upstream.body) {
			return sendApiError(
				event,
				502,
				'upstream_error',
				`Kamera mengembalikan HTTP ${upstream.status}`,
			);
		}

		const contentType =
			upstream.headers.get('content-type') || 'application/octet-stream';
		setHeader(event, 'Content-Type', contentType);
		setHeader(event, 'Cache-Control', 'no-cache, no-store');

		return sendStream(event, Readable.fromWeb(upstream.body as any));
	} catch (err: any) {
		return sendApiError(
			event,
			500,
			'proxy_error',
			err?.message || 'Gagal melakukan proxy stream kamera',
		);
	}
});
