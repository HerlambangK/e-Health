import net from 'node:net';
import type { IOpenService } from '~/server/models/NetworkDevice';
import type { OnvifDiscoveryMatch } from './onvif-discovery.service';
import type { SadpDiscoveryMatch } from './sadp-discovery.service';
import type { OuiInfo } from '~/server/utils/oui-vendor';

export interface RtspProbeResult {
	supported: boolean;
	serverHeader?: string;
	publicMethods?: string;
	requiresAuth: boolean;
}

export interface HttpBannerResult {
	serverHeader?: string;
	title?: string;
	manufacturerHint?: string;
}

export type DeviceConfidenceLevel =
	| 'Confirmed Camera'
	| 'Probable Camera'
	| 'Possible Camera'
	| 'Unknown Device';

export interface CctvClassificationResult {
	deviceType:
		| 'cctv'
		| 'router'
		| 'server'
		| 'workstation'
		| 'iot'
		| 'printer'
		| 'unknown';
	deviceRole: 'camera' | 'nvr' | 'dvr' | 'unknown';
	confidenceLevel: DeviceConfidenceLevel;
	cctvScore: number;
	indicators: string[];
	rtspSupported: boolean;
	onvifSupported: boolean;
	onvifEndpoint?: string;
	manufacturer?: string;
	modelName?: string;
	firmwareVersion?: string;
}

export async function probeRtspService(
	ip: string,
	port = 554,
	timeoutMs = 900,
): Promise<RtspProbeResult> {
	return new Promise((resolve) => {
		const socket = new net.Socket();
		let buffer = '';
		let settled = false;

		const finish = (res: RtspProbeResult) => {
			if (!settled) {
				settled = true;
				socket.destroy();
				resolve(res);
			}
		};

		socket.setTimeout(timeoutMs);
		socket.on('timeout', () => finish({ supported: false, requiresAuth: false }));
		socket.on('error', () => finish({ supported: false, requiresAuth: false }));

		socket.connect(port, ip, () => {
			const req =
				`OPTIONS rtsp://${ip}:${port}/ RTSP/1.0\r\n` +
				`CSeq: 1\r\n` +
				`User-Agent: eHealth-NetworkMonitor/1.0\r\n\r\n`;
			socket.write(req);
		});

		socket.on('data', (chunk) => {
			buffer += chunk.toString('utf8');
			if (buffer.includes('\r\n\r\n') || buffer.length > 2048) {
				const isRtsp = /^RTSP\/1\.\d\s+\d{3}/i.test(buffer);
				const serverMatch = buffer.match(/^Server:\s*(.+)$/im);
				const publicMatch = buffer.match(/^Public:\s*(.+)$/im);
				const requiresAuth = /^RTSP\/1\.\d\s+401/i.test(buffer);
				finish({
					supported: isRtsp,
					serverHeader: serverMatch?.[1]?.trim(),
					publicMethods: publicMatch?.[1]?.trim(),
					requiresAuth,
				});
			}
		});
	});
}

export async function probeHttpBanner(
	ip: string,
	port = 80,
	useHttps = false,
	timeoutMs = 1100,
): Promise<HttpBannerResult> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const proto = useHttps ? 'https' : 'http';
		const url = `${proto}://${ip}:${port}/`;
		const res = await fetch(url, {
			method: 'GET',
			redirect: 'manual',
			signal: controller.signal,
		});
		const serverHeader = res.headers.get('server') || undefined;
		const wwwAuth = res.headers.get('www-authenticate') || '';
		const contentType = res.headers.get('content-type') || '';
		let title: string | undefined;

		if (contentType.includes('text/html')) {
			const html = (await res.text()).slice(0, 4096);
			const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
			if (m) title = m[1].trim();
		}

		const combined = `${serverHeader || ''} ${wwwAuth} ${title || ''}`.toLowerCase();
		let manufacturerHint: string | undefined;
		if (combined.includes('hikvision') || combined.includes('app-webs') || combined.includes('dnvrs-webs')) {
			manufacturerHint = 'Hikvision';
		} else if (combined.includes('dahua')) {
			manufacturerHint = 'Dahua Technology';
		} else if (combined.includes('axis')) {
			manufacturerHint = 'Axis Communications';
		} else if (combined.includes('reolink')) {
			manufacturerHint = 'Reolink';
		} else if (combined.includes('uniview') || combined.includes('u-boot') || combined.includes('nvms')) {
			manufacturerHint = 'Uniview (UNV)';
		} else if (combined.includes('tp-link') || combined.includes('tapo')) {
			manufacturerHint = 'TP-Link';
		} else if (combined.includes('foscam')) {
			manufacturerHint = 'Foscam';
		} else if (combined.includes('vivotek')) {
			manufacturerHint = 'Vivotek';
		}

		return { serverHeader, title, manufacturerHint };
	} catch {
		return {};
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Multi-indicator classification: never classifies a host as CCTV solely because one port is open.
 * Combines ONVIF WS-Discovery, verified RTSP handshake, OUI vendor, SDK ports, and HTTP banners.
 */
export function classifyNetworkDevice(input: {
	openServices: IOpenService[];
	ouiInfo: OuiInfo;
	onvifMatch?: OnvifDiscoveryMatch;
	sadpMatch?: SadpDiscoveryMatch;
	rtspProbe?: RtspProbeResult;
	httpBanner?: HttpBannerResult;
	hostname?: string;
}): CctvClassificationResult {
	let score = 0;
	const indicators: string[] = [];
	const openPorts = new Set(input.openServices.map((s) => s.port));

	// Indicator 1: ONVIF WS-Discovery verified
	if (input.onvifMatch) {
		score += 45;
		indicators.push('ONVIF WS-Discovery match (UDP 3702)');
	}

	// Indicator 1b: Hikvision / EZVIZ SADP Discovery verified
	if (input.sadpMatch) {
		score += 50;
		indicators.push(
			`Hikvision/EZVIZ SADP Discovery verified (${input.sadpMatch.modelName || 'UDP 37020'})`,
		);
	}

	// Indicator 2: Real RTSP protocol handshake verified (ignore local MediaMTX gateway itself)
	const isLocalMediaMtxGateway = /mediamtx/i.test(input.rtspProbe?.serverHeader || '');
	const rtspSupported = Boolean(input.rtspProbe?.supported) && !isLocalMediaMtxGateway;
	if (rtspSupported) {
		score += 35;
		indicators.push(
			`RTSP service verified (${input.rtspProbe?.serverHeader || 'RTSP/1.0'})`,
		);
	} else if ((openPorts.has(554) || openPorts.has(8554)) && !isLocalMediaMtxGateway) {
		// Unverified port 554 alone is NOT enough for CCTV classification (score 20 < threshold 45)
		score += 20;
		indicators.push('Port RTSP (554/8554) terbuka');
	}

	// Indicator 3: MAC OUI belongs to known CCTV manufacturer
	if (input.ouiInfo.likelyCamera) {
		score += 30;
		indicators.push(`MAC OUI vendor CCTV (${input.ouiInfo.vendor})`);
	}

	// Indicator 4: Camera-specific HTTP/SDK ports & banners
	const sdkPorts = [8000, 37777, 34567, 8899];
	const matchedSdkPorts = sdkPorts.filter((p) => openPorts.has(p));
	if (matchedSdkPorts.length > 0) {
		score += 25;
		indicators.push(`Port SDK kamera terdeteksi (${matchedSdkPorts.join(', ')})`);
	}

	const bannerText = `${input.httpBanner?.serverHeader || ''} ${input.httpBanner?.title || ''} ${input.hostname || ''}`.toLowerCase();
	if (
		/ipcam|ipc|nvr|dvr|hikvision|dahua|axis|reolink|uniview|netcam|camera|onvif|webcam|tapo/i.test(
			bannerText,
		)
	) {
		score += 25;
		indicators.push(
			`HTTP/Hostname signature terdeteksi (${input.httpBanner?.title || input.httpBanner?.serverHeader || input.hostname})`,
		);
	}

	const cappedScore = Math.min(100, score);

	let deviceType: CctvClassificationResult['deviceType'] = 'unknown';
	if (
		cappedScore >= 45 ||
		(input.onvifMatch && rtspSupported) ||
		(rtspSupported && (input.ouiInfo.likelyCamera || matchedSdkPorts.length > 0 || Boolean(input.httpBanner?.manufacturerHint)))
	) {
		deviceType = 'cctv';
	} else if (openPorts.has(9100) || openPorts.has(631) || openPorts.has(515)) {
		deviceType = 'printer';
	} else if (
		input.ouiInfo.category === 'network' ||
		(openPorts.has(53) && (openPorts.has(80) || openPorts.has(443)))
	) {
		deviceType = 'router';
	} else if (input.ouiInfo.category === 'iot') {
		deviceType = 'iot';
	} else if (openPorts.has(22) || openPorts.has(3306) || openPorts.has(5432) || openPorts.has(27017)) {
		deviceType = 'server';
	} else if (input.ouiInfo.category === 'workstation' || openPorts.has(445) || openPorts.has(3389)) {
		deviceType = 'workstation';
	}

	const manufacturer =
		input.sadpMatch?.manufacturer ||
		input.onvifMatch?.manufacturer ||
		input.httpBanner?.manufacturerHint ||
		(input.ouiInfo.vendor !== 'Unknown' ? input.ouiInfo.vendor : undefined);

	const modelName =
		input.sadpMatch?.modelName || input.onvifMatch?.modelName || undefined;

	const firmwareVersion = input.sadpMatch?.firmwareVersion || undefined;

	let confidenceLevel: DeviceConfidenceLevel = 'Unknown Device';
	if (deviceType === 'cctv') {
		if (
			Boolean(input.onvifMatch) ||
			Boolean(input.sadpMatch) ||
			(rtspSupported && (input.ouiInfo.likelyCamera || matchedSdkPorts.length > 0 || Boolean(input.httpBanner?.manufacturerHint))) ||
			cappedScore >= 75
		) {
			confidenceLevel = 'Confirmed Camera';
		} else {
			confidenceLevel = 'Probable Camera';
		}
	} else if (cappedScore >= 20) {
		confidenceLevel = 'Possible Camera';
	}

	const roleSignal =
		`${modelName || ''} ${bannerText} ${(input.onvifMatch?.scopes || []).join(' ')}`.toLowerCase();
	let deviceRole: CctvClassificationResult['deviceRole'] = 'unknown';
	if (deviceType === 'cctv') {
		// Hikvision model families:
		//   DS-76xxNXI / DS-77xxNXI / DS-86xxNXI / DS-96xxNI -> NVR
		//   DS-72xx / DS-73xx (HQHI, HUHI, ...)              -> DVR
		//   DS-2CD...                                        -> IP camera
		//
		// The previous patterns ended in a trailing \b right after a digit
		// (e.g. /ds-7[6789]\b/), which can never match because \b requires a
		// word/non-word transition and the following character is another digit.
		// Every recorder in the fleet was therefore classified as a plain camera,
		// so multi-channel NVRs were registered as single-channel cameras and only
		// channel 1 was ever exposed. Match the family prefix with an explicit
		// digit class instead of relying on a boundary.
		if (
			/\b(nvr|dnvrs|nvr\d+|ivs)\b/i.test(roleSignal) ||
			/ds-(76|77|86|96)\d{2}/i.test(roleSignal)
		) {
			deviceRole = 'nvr';
		} else if (
			/\b(dvr|xvr|hvr)\b/i.test(roleSignal) ||
			/ds-7[23]\d{2}/i.test(roleSignal)
		) {
			deviceRole = 'dvr';
		} else {
			deviceRole = 'camera';
		}
	}

	return {
		deviceType,
		deviceRole,
		confidenceLevel,
		cctvScore: cappedScore,
		indicators,
		rtspSupported,
		onvifSupported: Boolean(input.onvifMatch) || openPorts.has(8899) || openPorts.has(2020),
		onvifEndpoint: input.onvifMatch?.onvifEndpoint,
		manufacturer,
		modelName,
		firmwareVersion,
	};
}
