import os from 'node:os';
import { sendSuccess } from '~/server/utils/response';

function getLocalLanIps(): string[] {
	const nets = os.networkInterfaces();
	const ips: string[] = [];
	for (const addrs of Object.values(nets)) {
		for (const addr of addrs || []) {
			if (addr.family === 'IPv4' && !addr.internal && !addr.address.startsWith('169.254.')) {
				ips.push(addr.address);
			}
		}
	}
	return ips;
}

/**
 * Public WebRTC ICE configuration endpoint for Web-Based DroidCam (/cam & /view).
 * Also returns local LAN IPv4 addresses so QR codes generated from `localhost`
 * can target the host's real LAN IP/HTTPS URL for phone scanning.
 */
export default defineEventHandler((event) => {
	const stunUrls = (
		process.env.DROIDCAM_STUN_URLS ||
		'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302'
	)
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);

	const iceServers: Array<Record<string, any>> = [{ urls: stunUrls }];

	const turnUrl = process.env.DROIDCAM_TURN_URL;
	if (turnUrl) {
		iceServers.push({
			urls: turnUrl.split(',').map((s) => s.trim()).filter(Boolean),
			username: process.env.DROIDCAM_TURN_USERNAME || '',
			credential: process.env.DROIDCAM_TURN_PASSWORD || '',
		});
	}

	return sendSuccess(event, {
		iceServers,
		hasTurnConfigured: Boolean(turnUrl),
		lanIps: getLocalLanIps(),
	});
});
