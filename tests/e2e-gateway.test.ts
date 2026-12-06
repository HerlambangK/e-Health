import { describe, it, expect } from 'vitest';

// Import the REAL fixed code paths
import { resolvePreferredPlaybackMode } from '../server/services/network/rtsp-streaming-gateway.service';
import {
	buildAuthenticatedUrl, decryptSecret, encryptSecret,
	validateCameraStreamUrl, maskStreamUrl,
} from '../server/utils/network-security';

const OPEN_CAM = 'rtsp://172.16.1.229:554/Streaming/Channels/101';
const OPEN_CAM2 = 'rtsp://172.16.1.228:554/Streaming/Channels/101';
const AUTH_CAM = 'rtsp://172.16.1.112:554/Streaming/Channels/101';

describe('E2E: real LAN cameras through repaired gateway logic', () => {
	it('1. SSRF guard still allows private LAN camera URLs', () => {
		const v = validateCameraStreamUrl(OPEN_CAM, '172.16.1.229');
		expect(v.valid).toBe(true);
	});

	it('2. SSRF guard rejects public/metadata targets', () => {
		expect(validateCameraStreamUrl('rtsp://8.8.8.8:554/x').valid).toBe(false);
		expect(validateCameraStreamUrl('rtsp://169.254.169.254/x').valid).toBe(false);
	});

	it('3. resolves HLS for HEVC camera (browser cannot decode HEVC over WebRTC)', async () => {
		const caps = {
			mediamtxAvailable: true, mediamtxApiUrl: '', mediamtxWhepBase: '',
			ffmpegAvailable: true, ffmpegPath: '/opt/homebrew/bin/ffmpeg',
			ffprobeAvailable: true, preferredMode: 'webrtc' as const, activeHlsStreams: 0,
		};
		// codec unknown -> must live-probe the real camera and route to HLS
		const mode = await resolvePreferredPlaybackMode({
			capabilities: caps, codec: undefined, authenticatedStreamUrl: OPEN_CAM,
		});
		console.log('  -> resolved mode:', JSON.stringify(mode));
		expect(mode.mode).toBe('hls');
		expect(mode.transcodesToH264).toBe(true);
		// ffprobe reports the HEVC spelling; both "HEVC" and "H265" must be caught
		expect(String(mode.codec).toUpperCase()).toMatch(/HEVC|H\.?265/);
	}, 40000);

	it('4. routes H264 camera to low-latency WebRTC', async () => {
		const caps = {
			mediamtxAvailable: true, mediamtxApiUrl: '', mediamtxWhepBase: '',
			ffmpegAvailable: true, ffmpegPath: '/opt/homebrew/bin/ffmpeg',
			ffprobeAvailable: true, preferredMode: 'webrtc' as const, activeHlsStreams: 0,
		};
		const mode = await resolvePreferredPlaybackMode({
			capabilities: caps, codec: 'H264', authenticatedStreamUrl: OPEN_CAM,
		});
		expect(mode.mode).toBe('webrtc');
	});

	it('5. falls back to HLS when MediaMTX is down', async () => {
		const caps = {
			mediamtxAvailable: false, mediamtxApiUrl: '', mediamtxWhepBase: '',
			ffmpegAvailable: true, ffmpegPath: '/usr/bin/ffmpeg',
			ffprobeAvailable: true, preferredMode: 'hls' as const, activeHlsStreams: 0,
		};
		const mode = await resolvePreferredPlaybackMode({
			capabilities: caps, codec: undefined, authenticatedStreamUrl: AUTH_CAM,
		});
		expect(mode.mode).toBe('hls');
	}, 20000);

	it('6. credential round-trip survives AES-256-GCM for a real Hikvision password', () => {
		const pw = 'Admin@Hik2026!';
		const restored = decryptSecret(encryptSecret(pw));
		expect(restored).toBe(pw);
		const url = buildAuthenticatedUrl('rtsp://172.16.1.112:554/Streaming/Channels/101', 'admin', pw);
		expect(url).toContain('@172.16.1.112');
		// credentials must never be exposed to the browser
		expect(maskStreamUrl(url)).not.toContain('Admin@Hik2026');
	});
});
