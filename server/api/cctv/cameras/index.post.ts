import CctvCamera from '~/server/models/CctvCamera';
import NetworkDevice from '~/server/models/NetworkDevice';
import {
	encryptSecret,
	isPrivateLanIp,
	maskStreamUrl,
	validateCameraStreamUrl,
} from '~/server/utils/network-security';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const body = await readBody(event);
		const {
			deviceId,
			cameraName,
			ipAddress,
			port,
			httpPort,
			macAddress,
			manufacturer,
			modelName,
			firmwareVersion,
			protocol,
			streamPath,
			rtspUrl,
			username,
			password,
			onvifSupported,
			onvifEndpoint,
			monitoringEnabled,
			discoveryMethod,
			location,
			notes,
			channelNumber,
			deviceRole,
		} = body || {};

		if (!cameraName || !ipAddress) {
			return sendApiError(
				event,
				400,
				'bad_request',
				'Nama kamera dan IP Address wajib diisi',
			);
		}

		// A single NVR/DVR address hosts one stream per channel, so the channel is
		// part of a camera's identity. Previously any second registration for the
		// same IP was rejected outright, which made it impossible to expose more
		// than channel 1 of a multi-channel recorder.
		const resolvedChannel = Math.max(1, Number(channelNumber) || 1);

		if (!isPrivateLanIp(ipAddress)) {
			await recordNetworkAudit({
				action: 'camera_add',
				event,
				targetType: 'camera',
				targetIp: ipAddress,
				summary: `Penambahan kamera ditolak (SSRF Guard): IP ${ipAddress} bukan IP LAN privat`,
				status: 'denied',
			});
			return sendApiError(
				event,
				400,
				'ssrf_blocked',
				'SSRF Protection: Alamat IP kamera harus berada pada jaringan LAN privat (RFC1918)',
			);
		}

		const resolvedProto = protocol || 'rtsp';
		const resolvedPort = Number(port) || (resolvedProto === 'http_mjpeg' || resolvedProto === 'hls' ? 80 : 554);
		const resolvedPath = (streamPath || (resolvedProto === 'http_mjpeg' ? '/video' : '/stream1')).startsWith('/')
			? streamPath || (resolvedProto === 'http_mjpeg' ? '/video' : '/stream1')
			: `/${streamPath}`;

		const rawUrl =
			rtspUrl?.trim() ||
			(resolvedProto === 'http_mjpeg' || resolvedProto === 'hls'
				? `http://${ipAddress}:${resolvedPort}${resolvedPath}`
				: `rtsp://${ipAddress}:${resolvedPort}${resolvedPath}`);

		const urlValidation = validateCameraStreamUrl(rawUrl, ipAddress);
		if (!urlValidation.valid) {
			return sendApiError(
				event,
				400,
				'invalid_url',
				urlValidation.reason || 'URL stream kamera tidak valid',
			);
		}

		const maskedDisplayUrl = maskStreamUrl(rawUrl);

		// Link NetworkDevice automatically if device exists with this IP
		let linkedDeviceId = deviceId;
		let detectedPorts: number[] = [resolvedPort];
		if (!linkedDeviceId) {
			const dev = await NetworkDevice.findOne({ ipAddress }).lean();
			if (dev) {
				linkedDeviceId = dev._id;
				detectedPorts = dev.openServices?.map((s: any) => s.port) || detectedPorts;
			}
		}

		const existing = await CctvCamera.findOne({
			ipAddress,
			channelNumber: resolvedChannel,
		}).lean();
		if (existing) {
			return sendApiError(
				event,
				409,
				'conflict',
				resolvedChannel > 1
					? `Channel ${resolvedChannel} pada ${ipAddress} sudah terdaftar (${existing.cameraName})`
					: `Kamera dengan IP ${ipAddress} sudah terdaftar (${existing.cameraName})`,
			);
		}

		// For a recorder channel, derive the stream path from the channel number
		// when the caller did not state one explicitly (Hikvision layout).
		let finalStreamPath = resolvedPath;
		if (
			!streamPath &&
			resolvedChannel > 1 &&
			(resolvedProto === 'rtsp' || resolvedProto === 'onvif')
		) {
			finalStreamPath = `/Streaming/Channels/${resolvedChannel}01`;
		}

		const hasCredentials = Boolean(username || password);
		const camera = await CctvCamera.create({
			deviceId: linkedDeviceId || undefined,
			cameraName: cameraName.trim(),
			ipAddress: ipAddress.trim(),
			port: resolvedPort,
			httpPort: Number(httpPort) || 80,
			macAddress: macAddress?.trim(),
			manufacturer: manufacturer?.trim() || 'Unknown',
			modelName: modelName?.trim() || 'Generic IP Camera',
			firmwareVersion: firmwareVersion?.trim(),
			protocol: resolvedProto,
			streamPath: finalStreamPath,
			channelNumber: resolvedChannel,
			deviceRole:
				deviceRole === 'nvr' || deviceRole === 'dvr' || deviceRole === 'camera'
					? deviceRole
					: 'camera',
			rtspDisplayUrl: maskedDisplayUrl,
			rtspUrlEncrypted: encryptSecret(maskedDisplayUrl),
			credentialsReference: hasCredentials
				? {
						usernameEncrypted: username ? encryptSecret(username) : undefined,
						passwordEncrypted: password ? encryptSecret(password) : undefined,
					}
				: undefined,
			hasCredentials,
			onvifSupported: Boolean(onvifSupported),
			onvifEndpoint: onvifEndpoint?.trim(),
			rtspSupported: resolvedProto === 'rtsp' || resolvedProto === 'onvif',
			detectedPorts,
			monitoringEnabled: Boolean(monitoringEnabled ?? true),
			discoveryMethod: discoveryMethod || 'manual',
			location: location?.trim(),
			notes: notes?.trim(),
			status: 'unknown',
			createdBy: event.context.user?._id || event.context.user?.id,
		});

		await recordNetworkAudit({
			action: 'camera_add',
			event,
			targetType: 'camera',
			targetId: String(camera._id),
			targetIp: camera.ipAddress,
			summary: `Menambahkan kamera CCTV "${camera.cameraName}" (${camera.ipAddress}, channel ${resolvedChannel}, protocol: ${camera.protocol})`,
			status: 'success',
		});

		const safeCamera = await CctvCamera.findById(camera._id).lean();
		return sendSuccess(event, safeCamera, 201);
	} catch (err: any) {
		console.error('[CCTV Camera Create Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menyimpan kamera CCTV',
		);
	}
});
