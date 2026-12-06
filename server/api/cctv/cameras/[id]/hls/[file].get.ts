import fs from 'node:fs/promises';
import path from 'node:path';
import { setHeader } from 'h3';
import CctvCamera from '~/server/models/CctvCamera';
import {
	getSafeHlsDir,
	touchCameraStream,
} from '~/server/services/network/rtsp-streaming-gateway.service';
import { sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id') || '';
		const file = getRouterParam(event, 'file') || '';

		// Strict filename sanitization to prevent path traversal
		if (!/^[a-zA-Z0-9_.-]+$/.test(file) || (!file.endsWith('.m3u8') && !file.endsWith('.ts'))) {
			return sendApiError(event, 400, 'invalid_file', 'Nama segmen HLS tidak valid');
		}

		const cam = await CctvCamera.findById(id).select('monitoringEnabled').lean();
		if (!cam || !cam.monitoringEnabled) {
			return sendApiError(event, 403, 'forbidden', 'Akses kamera tidak diizinkan');
		}

		// The browser polls this endpoint continuously while a tile is on screen;
		// treat that as activity so the idle reaper does not kill an in-progress
		// stream mid-playback.
		touchCameraStream(id);

		const dir = getSafeHlsDir(id);
		const filePath = path.join(dir, file);
		const content = await fs.readFile(filePath);

		if (file.endsWith('.m3u8')) {
			setHeader(event, 'Content-Type', 'application/vnd.apple.mpegurl');
			setHeader(event, 'Cache-Control', 'no-cache, no-store, must-revalidate');
		} else {
			setHeader(event, 'Content-Type', 'video/mp2t');
			// Segments are immutable once written; let the browser reuse them.
			setHeader(event, 'Cache-Control', 'public, max-age=10');
		}

		return content;
	} catch (err: any) {
		return sendApiError(
			event,
			404,
			'not_found',
			'Segmen HLS belum tersedia atau stream berhenti',
		);
	}
});
