import { testRtspConnection } from './camera-connection.service';
import type { OnvifStreamInfo } from './onvif-discovery.service';
import { validateCameraStreamUrl } from '~/server/utils/network-security';
import {
	groupOnvifProfilesByChannel,
	parseHikvisionIsapiChannels,
	type DiscoveredNvrChannel,
} from '~/server/utils/nvr-parsers';

export {
	groupOnvifProfilesByChannel,
	parseHikvisionIsapiChannels,
	type DiscoveredNvrChannel,
};

/**
 * Discovers NVR / DVR channels using ONLY authorized credentials and supported protocols
 * (ONVIF, Hikvision ISAPI, Dahua CGI, and authenticated RTSP channel enumeration).
 */
export async function discoverNvrChannels(input: {
	ipAddress: string;
	rtspPort: number;
	httpPort?: number;
	manufacturer?: string;
	deviceRole?: 'camera' | 'nvr' | 'dvr' | 'unknown';
	username?: string;
	password?: string;
	onvifProfiles?: OnvifStreamInfo['profiles'];
}): Promise<DiscoveredNvrChannel[]> {
	// 1. Try Hikvision ISAPI when HTTP + authorized credentials exist
	const vendor = (input.manufacturer || '').toLowerCase();
	const httpPort = input.httpPort || 80;
	if (input.username && (vendor.includes('hikvision') || input.deviceRole === 'nvr' || input.deviceRole === 'dvr')) {
		const isapiUrl = `http://${input.ipAddress}:${httpPort}/ISAPI/Streaming/channels`;
		if (validateCameraStreamUrl(isapiUrl, input.ipAddress).valid) {
			const controller = new AbortController();
			const timer = setTimeout(() => controller.abort(), 2200);
			try {
				const auth = Buffer.from(`${input.username}:${input.password || ''}`).toString('base64');
				const res = await fetch(isapiUrl, {
					method: 'GET',
					headers: { Authorization: `Basic ${auth}` },
					signal: controller.signal,
				});
				if (res.ok) {
					const xml = await res.text();
					const parsed = parseHikvisionIsapiChannels(xml);
					if (parsed.length > 0) return parsed;
				}
			} catch {
				// Ignore ISAPI failure; proceed with ONVIF/RTSP
			} finally {
				clearTimeout(timer);
			}
		}
	}

	// 2. ONVIF Multi-Profile grouping
	if (input.onvifProfiles && input.onvifProfiles.length > 0) {
		const onvifChannels = groupOnvifProfilesByChannel(input.onvifProfiles);
		if (onvifChannels.length > 1 || (input.deviceRole !== 'nvr' && input.deviceRole !== 'dvr')) {
			return onvifChannels;
		}
	}

	// 3. Controlled RTSP NVR/DVR channel enumeration (only when device is NVR/DVR)
	if (input.deviceRole === 'nvr' || input.deviceRole === 'dvr') {
		const isDahua = vendor.includes('dahua');
		const discovered: DiscoveredNvrChannel[] = [];
		let consecutiveMisses = 0;

		for (let ch = 1; ch <= 8; ch++) {
			const mainPath = isDahua
				? `/cam/realmonitor?channel=${ch}&subtype=0`
				: `/Streaming/Channels/${ch}01`;
			const subPath = isDahua
				? `/cam/realmonitor?channel=${ch}&subtype=1`
				: `/Streaming/Channels/${ch}02`;

			const probeRes = await testRtspConnection({
				rtspUrl: `rtsp://${input.ipAddress}:${input.rtspPort}${mainPath}`,
				username: input.username,
				password: input.password,
			});

			if (probeRes.success) {
				consecutiveMisses = 0;
				discovered.push({
					channelNumber: ch,
					channelName: `${input.deviceRole.toUpperCase()} CH${ch}`,
					mainStreamPath: mainPath,
					subStreamPath: subPath,
					codec: probeRes.codec,
					resolution: probeRes.resolution,
					source: 'rtsp_probe',
				});
			} else {
				consecutiveMisses++;
				// Stop immediately if auth failed on channel 1 or 2 channels in a row don't exist
				if (probeRes.requiresAuth || consecutiveMisses >= 2) {
					break;
				}
			}
		}

		if (discovered.length > 0) return discovered;
	}

	return [];
}
