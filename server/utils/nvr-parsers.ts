export interface OnvifProfileInput {
	name: string;
	token: string;
	encoding?: string;
	resolution?: string;
	rtspUrl?: string;
}

export interface DiscoveredNvrChannel {
	channelNumber: number;
	channelName: string;
	mainStreamPath: string;
	subStreamPath?: string;
	codec?: string;
	resolution?: string;
	source: 'onvif' | 'isapi' | 'dahua_cgi' | 'rtsp_probe';
}

/**
 * Parses Hikvision ISAPI `/ISAPI/Streaming/channels` XML response into Main/Sub
 * channel definitions.
 */
export function parseHikvisionIsapiChannels(xml: string): DiscoveredNvrChannel[] {
	const channelBlocks = xml.match(/<StreamingChannel\b[\s\S]*?<\/StreamingChannel>/gi) || [];
	const grouped = new Map<number, DiscoveredNvrChannel>();

	for (const block of channelBlocks) {
		const idMatch = block.match(/<id>\s*(\d+)\s*<\/id>/i);
		if (!idMatch) continue;
		const rawId = Number(idMatch[1]);
		// Hikvision convention: channel * 100 + streamType (e.g. 101=ch1 main, 102=ch1 sub, 201=ch2 main)
		const channelNumber = rawId >= 100 ? Math.floor(rawId / 100) : rawId;
		const streamIdx = rawId >= 100 ? rawId % 100 : 1;
		if (channelNumber < 1 || channelNumber > 64) continue;

		const nameMatch = block.match(/<channelName>\s*([^<]*)\s*<\/channelName>/i);
		const codecMatch = block.match(/<videoCodecType>\s*([^<]*)\s*<\/videoCodecType>/i);
		const wMatch = block.match(/<videoResolutionWidth>\s*(\d+)\s*<\/videoResolutionWidth>/i);
		const hMatch = block.match(/<videoResolutionHeight>\s*(\d+)\s*<\/videoResolutionHeight>/i);

		const existing = grouped.get(channelNumber) || {
			channelNumber,
			channelName: nameMatch?.[1]?.trim() || `Channel ${channelNumber}`,
			mainStreamPath: `/Streaming/Channels/${channelNumber}01`,
			source: 'isapi' as const,
		};

		if (streamIdx === 1) {
			existing.mainStreamPath = `/Streaming/Channels/${rawId}`;
			if (codecMatch?.[1]) existing.codec = codecMatch[1].trim().toUpperCase();
			if (wMatch?.[1] && hMatch?.[1]) {
				existing.resolution = `${wMatch[1]}x${hMatch[1]}`;
			}
			if (nameMatch?.[1]?.trim()) existing.channelName = nameMatch[1].trim();
		} else if (streamIdx === 2 && !existing.subStreamPath) {
			existing.subStreamPath = `/Streaming/Channels/${rawId}`;
		}

		grouped.set(channelNumber, existing);
	}

	return Array.from(grouped.values()).sort((a, b) => a.channelNumber - b.channelNumber);
}

/**
 * Groups ONVIF media profiles into logical camera channels (Main + Sub pairs).
 */
export function groupOnvifProfilesByChannel(
	profiles: OnvifProfileInput[],
): DiscoveredNvrChannel[] {
	if (!profiles.length) return [];

	const channels = new Map<number, DiscoveredNvrChannel>();

	for (let i = 0; i < profiles.length; i++) {
		const p = profiles[i];
		if (!p.rtspUrl) continue;

		let rtspPath = '';
		try {
			const parsed = new URL(p.rtspUrl);
			rtspPath = parsed.pathname + parsed.search;
		} catch {
			continue;
		}

		let channelNumber = 1;
		const hikMatch = rtspPath.match(/\/Streaming\/Channels\/(\d)(\d{2})/i);
		const queryMatch = rtspPath.match(/[?&]channel=(\d+)/i);
		const chNameMatch = `${p.token} ${p.name}`.match(/(?:ch|channel|cam)[_-]?(\d+)/i);

		if (hikMatch) {
			channelNumber = Number(hikMatch[1]) || 1;
		} else if (queryMatch) {
			channelNumber = Number(queryMatch[1]) || 1;
		} else if (chNameMatch) {
			channelNumber = Number(chNameMatch[1]) || 1;
		} else if (profiles.length > 2) {
			const isSub = /sub|minor|ext|2|02$/i.test(`${p.token} ${p.name}`);
			channelNumber = isSub ? Math.max(1, channels.size) : channels.size + 1;
		}

		const isSubStream =
			(hikMatch && hikMatch[2] === '02') ||
			/subtype=1/i.test(rtspPath) ||
			/sub|minor|low/i.test(`${p.name} ${p.token}`);

		const existing = channels.get(channelNumber);
		if (!existing) {
			channels.set(channelNumber, {
				channelNumber,
				channelName: p.name || `Channel ${channelNumber}`,
				mainStreamPath: rtspPath,
				codec: p.encoding?.toUpperCase(),
				resolution: p.resolution,
				source: 'onvif',
			});
		} else if (isSubStream && !existing.subStreamPath) {
			existing.subStreamPath = rtspPath;
		} else if (!isSubStream && existing.mainStreamPath === existing.subStreamPath) {
			existing.mainStreamPath = rtspPath;
		}
	}

	return Array.from(channels.values()).sort((a, b) => a.channelNumber - b.channelNumber);
}
