import {
	ensureHlsStreamStarted,
	ensureMediaMtxPath,
	getAuthorizedCameraStreamSource,
	getStreamingGatewayCapabilities,
	resolvePreferredPlaybackMode,
} from '~/server/services/network/rtsp-streaming-gateway.service';
import { pingHost, probeTcpPort } from '~/server/services/network/ip-scanner.service';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const id = getRouterParam(event, 'id');
		if (!id) {
			return sendApiError(event, 400, 'bad_request', 'ID kamera wajib diisi');
		}

		const {
			camera,
			authenticatedUrl,
			credentialSource,
			credentialLabel,
			credentialOutcome,
		} = await getAuthorizedCameraStreamSource(id);
		const caps = await getStreamingGatewayCapabilities();

		const targetPort =
			camera.protocol === 'http_mjpeg' || camera.protocol === 'hls'
				? camera.httpPort || 80
				: camera.port || 554;

		const portOpen = await probeTcpPort(camera.ipAddress, targetPort, 800);

		if (!portOpen) {
			// Check if camera host is actually online on LAN (e.g., EZVIZ/Hikvision SDK port 8000 or ping)
			const [sdk8000, pingRes] = await Promise.all([
				probeTcpPort(camera.ipAddress, 8000, 600),
				pingHost(camera.ipAddress, 600),
			]);

			if (sdk8000 || pingRes.alive) {
				const isEzvizOrHik =
					sdk8000 ||
					/ezviz|hikvision/i.test(camera.manufacturer || '');

				return sendSuccess(event, {
					cameraId: id,
					cameraName: camera.cameraName,
					mode: 'unavailable',
					errorCode: 'rtsp_disabled_on_camera',
					message: isEzvizOrHik
						? `Kamera ${camera.modelName || 'EZVIZ/Hikvision'} terdeteksi ONLINE di ${camera.ipAddress} (port 8000 aktif), namun port RTSP ${targetPort} masih tertutup pada kamera.`
						: `Host ${camera.ipAddress} merespons di LAN, tetapi port stream ${targetPort} belum terbuka/aktif.`,
					guidance: isEzvizOrHik
						? [
								'Buka aplikasi EZVIZ di HP ➔ pilih kamera ➔ Pengaturan (Settings) ➔ Pengaturan Jaringan Lokal / LAN Live View ➔ Aktifkan RTSP.',
								'Masukkan username "admin" & password berupa Verification Code (6 huruf kapital di stiker bawah kamera) di Konfigurasi Kamera.',
								'Gunakan stream path "/h264_stream" (EZVIZ) atau "/Streaming/Channels/101" (Hikvision), lalu klik Test Connection.',
							]
						: [
								`Pastikan layanan RTSP/HTTP pada kamera ${camera.ipAddress} aktif di port ${targetPort}.`,
								'Verifikasi port, stream path, serta username & password kamera pada halaman Detail Kamera.',
							],
				});
			}

			return sendSuccess(event, {
				cameraId: id,
				cameraName: camera.cameraName,
				mode: 'unavailable',
				errorCode: 'camera_unreachable',
				message: `Kamera ${camera.ipAddress}:${targetPort} sedang offline atau tidak dapat dijangkau dari jaringan server.`,
				guidance: [
					'Periksa kabel LAN / koneksi Wi-Fi dan catu daya kamera.',
					'Pastikan IP kamera tidak berubah (disarankan DHCP Reservation / Static IP).',
				],
			});
		}

		// HTTP MJPEG / HLS cameras authenticate via HTTP Basic and are proxied
		// directly without transcoding, so the RTSP credential gate below does not
		// apply to them.
		if (camera.protocol === 'http_mjpeg' || camera.protocol === 'hls') {
			await recordNetworkAudit({
				action: 'camera_stream_access',
				event,
				targetType: 'camera',
				targetId: id,
				targetIp: camera.ipAddress,
				summary: `Mengakses live stream kamera "${camera.cameraName}" (${camera.ipAddress})`,
				status: 'success',
				metadata: {
					mode: camera.protocol === 'hls' ? 'hls' : 'mjpeg_proxy',
					protocol: camera.protocol,
					credentialSource,
					credentialOutcome,
				},
			});
			return sendSuccess(event, {
				cameraId: id,
				cameraName: camera.cameraName,
				mode: camera.protocol === 'hls' ? 'hls' : 'mjpeg_proxy',
				streamUrl: `/api/cctv/cameras/${id}/proxy`,
			});
		}

		// The TCP port is open but no credential set was accepted — this is the
		// dominant real-world failure for Hikvision/Dahua fleets whose
		// administrator credentials were never entered into the Credential Vault.
		if (credentialOutcome === 'rejected') {
			return sendSuccess(event, {
				cameraId: id,
				cameraName: camera.cameraName,
				mode: 'unavailable',
				errorCode: 'authentication_failed',
				message: `Kamera ${camera.ipAddress} menolak kredensial yang tersimpan (RTSP 401/403). Port ${targetPort} terbuka, namun username/password tidak diterima.`,
				guidance: [
					'Perbarui username & password resmi kamera pada halaman Detail Kamera atau Credential Vault.',
					'Pastikan profil Vault sudah cocok dengan vendor/subnet kamera ini.',
					'Jalankan "Test Connection" untuk memastikan kredensial diterima sebelum membuka Live Monitoring.',
				],
			});
		}

		if (credentialOutcome === 'absent') {
			return sendSuccess(event, {
				cameraId: id,
				cameraName: camera.cameraName,
				mode: 'unavailable',
				errorCode: 'credentials_required',
				message: `Kamera ${camera.ipAddress}:${targetPort} menolak akses tanpa autentikasi, dan belum ada kredensial resmi yang tersimpan untuk kamera ini.`,
				guidance: [
					'Buka halaman Detail Kamera, lalu isi Username & Password resmi kamera.',
					'Atau tambahkan profil kredensial pada Credential Vault (vendor/subnet sesuai), agar berlaku untuk seluruh kamera sejenis.',
					'Kredensial disimpan terenkripsi AES-256-GCM dan tidak pernah dikirim ke browser.',
				],
			});
		}

		await recordNetworkAudit({
			action: 'camera_stream_access',
			event,
			targetType: 'camera',
			targetId: id,
			targetIp: camera.ipAddress,
			summary: `Mengakses live stream kamera "${camera.cameraName}" (${camera.ipAddress})`,
			status: 'success',
			metadata: {
				mode: caps.preferredMode,
				protocol: camera.protocol,
				credentialSource,
				credentialLabel,
				credentialOutcome,
			},
		});

		// Priority 1: WebRTC (WHEP) via MediaMTX gateway (lowest latency).
		// H.265 sources are deliberately routed to HLS instead — browsers cannot
		// decode HEVC over WebRTC, which yields a connected session with a black
		// screen.
		const playback = await resolvePreferredPlaybackMode({
			capabilities: caps,
			codec: camera.codec,
			authenticatedStreamUrl: authenticatedUrl,
		});

		if (playback.mode === 'webrtc') {
			try {
				await ensureMediaMtxPath(id, authenticatedUrl, caps.mediamtxApiUrl);
				return sendSuccess(event, {
					cameraId: id,
					cameraName: camera.cameraName,
					mode: 'webrtc',
					whepUrl: `/api/cctv/cameras/${id}/whep`,
					credentialSource,
					codec: playback.codec,
				});
			} catch (gatewayErr: any) {
				console.warn(
					`[CCTV] MediaMTX path setup gagal untuk ${id}, beralih ke HLS:`,
					gatewayErr?.message,
				);
			}
		}

		// Priority 2: Low-latency HLS via FFmpeg RTSP gateway (also the H.265 path)
		if (caps.ffmpegAvailable) {
			try {
				await ensureHlsStreamStarted(id, authenticatedUrl, camera.codec);
				return sendSuccess(event, {
					cameraId: id,
					cameraName: camera.cameraName,
					mode: 'hls',
					playlistUrl: `/api/cctv/cameras/${id}/hls/index.m3u8`,
					credentialSource,
					codec: playback.codec,
					transcoded: playback.transcodesToH264 || false,
				});
			} catch (hlsErr: any) {
				return sendSuccess(event, {
					cameraId: id,
					cameraName: camera.cameraName,
					mode: 'unavailable',
					errorCode: 'gateway_error',
					message:
						hlsErr?.message ||
						'Gateway HLS gagal memulai konversi stream kamera.',
					guidance: [
						'Kredensial sudah tersimpan, namun gateway gagal menarik stream dari kamera.',
						'Periksa stream path kamera (Hikvision: /Streaming/Channels/101) dan pastikan codec didukung.',
					],
				});
			}
		}

		return sendSuccess(event, {
			cameraId: id,
			cameraName: camera.cameraName,
			mode: 'unavailable',
			errorCode: 'gateway_not_installed',
			message:
				credentialOutcome === 'not_required'
					? 'Kamera dapat diakses tanpa kredensial, namun server belum memiliki MediaMTX (WebRTC) atau FFmpeg (HLS) untuk konversi RTSP.'
					: 'Browser tidak dapat memutar RTSP secara langsung. Server belum memiliki MediaMTX (WebRTC) atau FFmpeg (HLS) untuk konversi RTSP.',
			guidance: [
				'Jalankan MediaMTX (brew services start mediamtx) atau install FFmpeg di server lokal.',
				'Untuk kamera dengan HTTP MJPEG endpoint, ubah protokol kamera ke "http_mjpeg" di pengaturan detail kamera.',
			],
		});
	} catch (err: any) {
		console.error('[CCTV Stream Init Error]:', err);
		return sendApiError(
			event,
			400,
			'stream_error',
			err?.message || 'Gagal memulai live stream kamera',
		);
	}
});
