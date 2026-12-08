export type ResolutionPreset = '4k' | '1080p' | '720p';
export type NetworkMode = 'dual_auto' | 'lan_only' | 'turn_relay';

export const RESOLUTION_PRESETS: Record<
	ResolutionPreset,
	{ width: number; height: number; label: string }
> = {
	'4k': { width: 3840, height: 2160, label: '4K UHD (2160p)' },
	'1080p': { width: 1920, height: 1080, label: 'Full HD (1080p)' },
	'720p': { width: 1280, height: 720, label: 'HD (720p)' },
};

export function getFallbackResolutionChain(
	target: ResolutionPreset,
): ResolutionPreset[] {
	if (target === '4k') return ['4k', '1080p', '720p'];
	if (target === '1080p') return ['1080p', '720p'];
	return ['720p'];
}

export function buildVideoConstraints(options: {
	preset: ResolutionPreset;
	fps: 30 | 60;
	facingMode: 'environment' | 'user';
	deviceId?: string;
}): MediaTrackConstraints {
	const dim = RESOLUTION_PRESETS[options.preset];
	const base: MediaTrackConstraints = {
		width: { ideal: dim.width },
		height: { ideal: dim.height },
		frameRate: { ideal: options.fps, max: options.fps },
	};
	if (options.deviceId) {
		base.deviceId = { exact: options.deviceId };
	} else {
		base.facingMode = { ideal: options.facingMode };
	}
	return base;
}

/**
 * Prioritizes hardware-accelerated codecs (H.264 -> VP9 -> AV1 -> VP8)
 * to minimize mobile CPU load & overheating during 1080p/4K WebRTC streaming.
 */
export function sortHardwareCodecs<T extends { mimeType: string }>(
	codecs: T[],
): T[] {
	const priority = (mime: string) => {
		const m = mime.toLowerCase();
		if (m === 'video/h264') return 0;
		if (m === 'video/vp9') return 1;
		if (m === 'video/av1') return 2;
		if (m === 'video/vp8') return 3;
		return 10;
	};
	return [...codecs].sort((a, b) => priority(a.mimeType) - priority(b.mimeType));
}

export function applyHardwareCodecPreference(pc: RTCPeerConnection) {
	if (typeof RTCRtpReceiver === 'undefined' || !RTCRtpReceiver.getCapabilities) {
		return;
	}
	const caps = RTCRtpReceiver.getCapabilities('video');
	if (!caps?.codecs?.length) return;
	const sorted = sortHardwareCodecs(caps.codecs);
	for (const transceiver of pc.getTransceivers()) {
		if (
			transceiver.sender?.track?.kind === 'video' &&
			typeof transceiver.setCodecPreferences === 'function'
		) {
			try {
				transceiver.setCodecPreferences(sorted);
			} catch {
				// Browser may reject specific codec profiles safely
			}
		}
	}
}

export async function applySenderAdaptiveBitrate(
	pc: RTCPeerConnection,
	preset: ResolutionPreset,
	fps: 30 | 60,
) {
	const maxBitrate =
		preset === '4k'
			? 12_000_000
			: preset === '1080p'
				? fps === 60
					? 6_000_000
					: 4_000_000
				: 2_500_000;

	for (const sender of pc.getSenders()) {
		if (sender.track?.kind !== 'video') continue;
		try {
			const params = sender.getParameters();
			if (!params.encodings || params.encodings.length === 0) {
				params.encodings = [{}];
			}
			params.encodings[0].maxBitrate = maxBitrate;
			params.encodings[0].maxFramerate = fps;
			(params as any).degradationPreference = 'maintain-framerate';
			await sender.setParameters(params);
		} catch {
			// Fallback to browser default congestion control
		}
	}
}

export function buildIceConfiguration(
	mode: NetworkMode,
	iceServers: RTCIceServer[],
): RTCConfiguration {
	if (mode === 'lan_only') {
		return {
			iceServers: [],
			iceTransportPolicy: 'all',
		};
	}
	if (mode === 'turn_relay') {
		return {
			iceServers,
			iceTransportPolicy: 'relay',
		};
	}
	return {
		iceServers,
		iceTransportPolicy: 'all',
	};
}
