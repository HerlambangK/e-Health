import CctvCamera from '~/server/models/CctvCamera';
import {
	encryptSecret,
	maskStreamUrl,
	validateCameraStreamUrl,
} from '~/server/utils/network-security';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { stopCameraStreamProcess } from '~/server/services/network/rtsp-streaming-gateway.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		const body = await readBody(event);

		const existing = await CctvCamera.findById(id).select(
			'+rtspUrlEncrypted +credentialsReference',
		);
		if (!existing) {
			return sendApiError(event, 404, 'not_found', 'Kamera CCTV tidak ditemukan');
		}

		if (typeof body?.cameraName === 'string' && body.cameraName.trim()) {
			existing.cameraName = body.cameraName.trim();
		}
		if (typeof body?.location === 'string') existing.location = body.location.trim();
		if (typeof body?.manufacturer === 'string')
			existing.manufacturer = body.manufacturer.trim();
		if (typeof body?.modelName === 'string')
			existing.modelName = body.modelName.trim();
		if (typeof body?.notes === 'string') existing.notes = body.notes.trim();
		if (typeof body?.selectedProfile === 'string')
			existing.selectedProfile = body.selectedProfile.trim();
		if (typeof body?.monitoringEnabled === 'boolean') {
			existing.monitoringEnabled = body.monitoringEnabled;
			if (!body.monitoringEnabled && id) {
				stopCameraStreamProcess(id);
			}
		}

		if (
			body?.protocol === 'rtsp' ||
			body?.protocol === 'onvif' ||
			body?.protocol === 'http_mjpeg' ||
			body?.protocol === 'hls'
		) {
			existing.protocol = body.protocol;
		}
		if (typeof body?.port === 'number' && body.port > 0 && body.port <= 65535) {
			existing.port = body.port;
		}
		if (typeof body?.httpPort === 'number' && body.httpPort > 0 && body.httpPort <= 65535) {
			existing.httpPort = body.httpPort;
		}
		if (typeof body?.streamPath === 'string' && body.streamPath.trim()) {
			existing.streamPath = body.streamPath.trim().startsWith('/')
				? body.streamPath.trim()
				: `/${body.streamPath.trim()}`;
		}

		const candidateUrl =
			(typeof body?.rtspUrl === 'string' && body.rtspUrl.trim()) ||
			(existing.protocol === 'http_mjpeg' || existing.protocol === 'hls'
				? `http://${existing.ipAddress}:${existing.httpPort || 80}${existing.streamPath}`
				: `rtsp://${existing.ipAddress}:${existing.port || 554}${existing.streamPath}`);

		const validation = validateCameraStreamUrl(candidateUrl, existing.ipAddress);
		if (!validation.valid) {
			return sendApiError(
				event,
				400,
				'invalid_url',
				validation.reason || 'URL stream tidak valid',
			);
		}

		const maskedDisplay = maskStreamUrl(candidateUrl);
		existing.rtspDisplayUrl = maskedDisplay;
		existing.rtspUrlEncrypted = encryptSecret(maskedDisplay);

		let credentialsUpdated = false;
		if (typeof body?.username === 'string' && body.username.trim()) {
			existing.credentialsReference = existing.credentialsReference || {};
			existing.credentialsReference.usernameEncrypted = encryptSecret(
				body.username.trim(),
			);
			existing.hasCredentials = true;
			credentialsUpdated = true;
		}
		if (typeof body?.password === 'string' && body.password.length > 0) {
			existing.credentialsReference = existing.credentialsReference || {};
			existing.credentialsReference.passwordEncrypted = encryptSecret(
				body.password,
			);
			existing.hasCredentials = true;
			credentialsUpdated = true;
		}
		if (body?.clearCredentials === true) {
			existing.credentialsReference = undefined;
			existing.hasCredentials = false;
			credentialsUpdated = true;
		}

		await existing.save();

		await recordNetworkAudit({
			action: credentialsUpdated ? 'camera_credentials_update' : 'camera_update',
			event,
			targetType: 'camera',
			targetId: String(existing._id),
			targetIp: existing.ipAddress,
			summary: `Memperbarui konfigurasi kamera "${existing.cameraName}" (${existing.ipAddress})`,
			status: 'success',
			metadata: {
				monitoringEnabled: existing.monitoringEnabled,
				protocol: existing.protocol,
				credentialsUpdated,
			},
		});

		const safe = await CctvCamera.findById(existing._id).lean();
		return sendSuccess(event, safe);
	} catch (err: any) {
		console.error('[CCTV Camera Update Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memperbarui kamera CCTV',
		);
	}
});
