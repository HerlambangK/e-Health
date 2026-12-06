import crypto from 'node:crypto';
import net from 'node:net';
import CctvCamera from '~/server/models/CctvCamera';
import CameraCredentialProfile from '~/server/models/CameraCredentialProfile';
import {
	buildAuthenticatedUrl,
	decryptSecret,
	encryptSecret,
	isIpInCidr,
	maskStreamUrl,
	validateCameraStreamUrl,
} from '~/server/utils/network-security';
import { fetchOnvifDeviceDetails } from './onvif-discovery.service';
import { pingHost, probeTcpPort } from './ip-scanner.service';
import { inspectStreamWithFfprobe } from './rtsp-streaming-gateway.service';

export interface CameraTestResult {
	success: boolean;
	message: string;
	latencyMs: number;
	codec?: string;
	resolution?: string;
	requiresAuth?: boolean;
	profiles?: Array<{
		name: string;
		token: string;
		resolution?: string;
		encoding?: string;
		rtspPath?: string;
	}>;
}

function buildDigestHeader(params: {
	method: string;
	uri: string;
	username: string;
	password: string;
	wwwAuth: string;
}): string {
	const realmMatch = params.wwwAuth.match(/realm="([^"]+)"/i);
	const nonceMatch = params.wwwAuth.match(/nonce="([^"]+)"/i);
	const qopMatch = params.wwwAuth.match(/qop="([^"]+)"/i);

	const realm = realmMatch?.[1] || '';
	const nonce = nonceMatch?.[1] || '';
	const ha1 = crypto
		.createHash('md5')
		.update(`${params.username}:${realm}:${params.password}`)
		.digest('hex');
	const ha2 = crypto
		.createHash('md5')
		.update(`${params.method}:${params.uri}`)
		.digest('hex');

	if (qopMatch && qopMatch[1].includes('auth')) {
		const nc = '00000001';
		const cnonce = crypto.randomBytes(8).toString('hex');
		const response = crypto
			.createHash('md5')
			.update(`${ha1}:${nonce}:${nc}:${cnonce}:auth:${ha2}`)
			.digest('hex');
		return `Digest username="${params.username}", realm="${realm}", nonce="${nonce}", uri="${params.uri}", qop=auth, nc=${nc}, cnonce="${cnonce}", response="${response}"`;
	}

	const response = crypto
		.createHash('md5')
		.update(`${ha1}:${nonce}:${ha2}`)
		.digest('hex');
	return `Digest username="${params.username}", realm="${realm}", nonce="${nonce}", uri="${params.uri}", response="${response}"`;
}

function sendRtspCommand(
	ip: string,
	port: number,
	requestText: string,
	timeoutMs = 2500,
): Promise<string> {
	return new Promise((resolve, reject) => {
		const socket = new net.Socket();
		let buffer = '';
		let settled = false;

		const done = (err?: Error) => {
			if (!settled) {
				settled = true;
				socket.destroy();
				if (err) reject(err);
				else resolve(buffer);
			}
		};

		socket.setTimeout(timeoutMs);
		socket.on('timeout', () => done(new Error('RTSP connection timeout')));
		socket.on('error', (err) => done(err));
		socket.connect(port, ip, () => {
			socket.write(requestText);
		});
		socket.on('data', (chunk) => {
			buffer += chunk.toString('utf8');
			if (buffer.includes('\r\n\r\n')) {
				// Wait briefly for SDP body if Content-Length present
				const clMatch = buffer.match(/Content-Length:\s*(\d+)/i);
				const cl = clMatch ? Number(clMatch[1]) : 0;
				const bodyIdx = buffer.indexOf('\r\n\r\n') + 4;
				if (buffer.length - bodyIdx >= cl) {
					done();
				}
			}
		});
	});
}

function parseSdpInfo(sdp: string): { codec?: string; resolution?: string } {
	const codecMatch = sdp.match(/a=rtpmap:\d+\s+([A-Za-z0-9_-]+)\//i);
	const dimMatch = sdp.match(/a=x-dimensions:(\d+),(\d+)/i);
	const framesizeMatch = sdp.match(/a=framesize:\d+\s+(\d+)-(\d+)/i);
	let resolution: string | undefined;
	if (dimMatch) resolution = `${dimMatch[1]}x${dimMatch[2]}`;
	else if (framesizeMatch) resolution = `${framesizeMatch[1]}x${framesizeMatch[2]}`;
	return {
		codec: codecMatch?.[1]?.toUpperCase(),
		resolution,
	};
}

export async function testRtspConnection(options: {
	rtspUrl: string;
	username?: string;
	password?: string;
}): Promise<CameraTestResult> {
	const started = Date.now();
	const parsed = new URL(options.rtspUrl);
	const ip = parsed.hostname;
	const port = Number(parsed.port || 554);
	const cleanUri = maskStreamUrl(options.rtspUrl);

	try {
		// Step 1: DESCRIBE without auth first to see challenge or open access
		const describeReq =
			`DESCRIBE ${cleanUri} RTSP/1.0\r\n` +
			`CSeq: 1\r\n` +
			`Accept: application/sdp\r\n` +
			`User-Agent: eHealth-CCTV/1.0\r\n\r\n`;

		let res = await sendRtspCommand(ip, port, describeReq, 2800);
		let statusMatch = res.match(/^RTSP\/1\.\d\s+(\d{3})\s*(.*)$/m);
		let code = statusMatch ? Number(statusMatch[1]) : 0;

		if (code === 401) {
			if (!options.username) {
				return {
					success: false,
					requiresAuth: true,
					latencyMs: Date.now() - started,
					message:
						'Kamera merespon 401 Unauthorized. Masukkan username & password kamera resmi.',
				};
			}

			const authMatch = res.match(/^WWW-Authenticate:\s*(.+)$/im);
			const wwwAuth = authMatch?.[1]?.trim() || '';
			let authHeader = '';

			if (/^Digest/i.test(wwwAuth)) {
				authHeader = buildDigestHeader({
					method: 'DESCRIBE',
					uri: cleanUri,
					username: options.username,
					password: options.password || '',
					wwwAuth,
				});
			} else {
				const token = Buffer.from(
					`${options.username}:${options.password || ''}`,
				).toString('base64');
				authHeader = `Basic ${token}`;
			}

			const authedReq =
				`DESCRIBE ${cleanUri} RTSP/1.0\r\n` +
				`CSeq: 2\r\n` +
				`Authorization: ${authHeader}\r\n` +
				`Accept: application/sdp\r\n` +
				`User-Agent: eHealth-CCTV/1.0\r\n\r\n`;

			res = await sendRtspCommand(ip, port, authedReq, 2800);
			statusMatch = res.match(/^RTSP\/1\.\d\s+(\d{3})\s*(.*)$/m);
			code = statusMatch ? Number(statusMatch[1]) : 0;
		}

		const latencyMs = Date.now() - started;

		if (code >= 200 && code < 300) {
			const sdp = parseSdpInfo(res);
			return {
				success: true,
				latencyMs,
				codec: sdp.codec,
				resolution: sdp.resolution,
				message: `Koneksi RTSP berhasil (${code} OK${sdp.codec ? `, Codec ${sdp.codec}` : ''})`,
			};
		}

		if (code === 401 || code === 403) {
			return {
				success: false,
				requiresAuth: true,
				latencyMs,
				message: `Autentikasi ditolak kamera (RTSP ${code}). Periksa kembali username & password.`,
			};
		}

		return {
			success: false,
			latencyMs,
			message: `Kamera mengembalikan status RTSP ${code || 'tidak dikenal'}. Periksa stream path (${parsed.pathname}).`,
		};
	} catch (err: any) {
		return {
			success: false,
			latencyMs: Date.now() - started,
			message: `Gagal terhubung ke kamera (${ip}:${port}): ${err?.message || 'Connection refused/timeout'}`,
		};
	}
}

export async function testHttpStreamConnection(options: {
	url: string;
	username?: string;
	password?: string;
}): Promise<CameraTestResult> {
	const started = Date.now();
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 3000);
	try {
		const headers: Record<string, string> = {};
		if (options.username) {
			headers['Authorization'] =
				'Basic ' +
				Buffer.from(`${options.username}:${options.password || ''}`).toString(
					'base64',
				);
		}
		const res = await fetch(options.url, {
			method: 'GET',
			headers,
			signal: controller.signal,
		});
		const latencyMs = Date.now() - started;
		if (res.ok) {
			return {
				success: true,
				latencyMs,
				message: `Stream HTTP terhubung (${res.status} ${res.headers.get('content-type') || ''})`,
			};
		}
		return {
			success: false,
			latencyMs,
			requiresAuth: res.status === 401 || res.status === 403,
			message: `Endpoint HTTP mengembalikan status ${res.status}`,
		};
	} catch (err: any) {
		return {
			success: false,
			latencyMs: Date.now() - started,
			message: `Gagal terhubung via HTTP: ${err?.message || 'Timeout'}`,
		};
	} finally {
		clearTimeout(timer);
	}
}

export async function runAndPersistCameraTest(cameraId: string): Promise<CameraTestResult> {
	const cam = await CctvCamera.findById(cameraId).select(
		'+rtspUrlEncrypted +credentialsReference',
	);
	if (!cam) {
		throw new Error('Kamera CCTV tidak ditemukan');
	}

	const username = decryptSecret(cam.credentialsReference?.usernameEncrypted);
	const password = decryptSecret(cam.credentialsReference?.passwordEncrypted);
	const decryptedUrl = decryptSecret(cam.rtspUrlEncrypted);

	const fallbackUrl =
		cam.protocol === 'http_mjpeg' || cam.protocol === 'hls'
			? `http://${cam.ipAddress}:${cam.httpPort || 80}${cam.streamPath || '/video'}`
			: `rtsp://${cam.ipAddress}:${cam.port || 554}${cam.streamPath || '/stream1'}`;

	const targetUrl = decryptedUrl || fallbackUrl;
	const validation = validateCameraStreamUrl(targetUrl, cam.ipAddress);
	if (!validation.valid) {
		const failResult: CameraTestResult = {
			success: false,
			latencyMs: 0,
			message: validation.reason || 'URL kamera tidak valid',
		};
		cam.status = 'offline';
		cam.lastTestResult = { ...failResult, checkedAt: new Date() };
		await cam.save();
		return failResult;
	}

	// Fall back to administrator-authorized Credential Vault profiles when the
	// camera itself has no usable credentials. Without this, every camera in a
	// Hikvision/Dahua fleet keeps reporting "authentication required" even after
	// the operator has stored the correct credentials centrally.
	let effectiveUsername = username;
	let effectivePassword = password;

	if (!effectiveUsername) {
		const vaultProfiles = await CameraCredentialProfile.find({ isActive: true })
			.select('+usernameEncrypted +passwordEncrypted')
			.sort({ priority: 1 })
			.lean();

		for (const profile of vaultProfiles) {
			const vendorScope = (profile.vendorScope || 'all').toLowerCase();
			const manufacturer = (cam.manufacturer || '').toLowerCase();
			const vendorMatch =
				vendorScope === 'all' ||
				(manufacturer &&
					(manufacturer.includes(vendorScope) ||
						vendorScope.includes(manufacturer)));
			if (!vendorMatch) continue;

			const subnetScope = (profile.subnetScope || 'all').trim();
			if (subnetScope && subnetScope !== 'all') {
				const subnetMatch = subnetScope.includes('/')
					? isIpInCidr(cam.ipAddress, subnetScope)
					: cam.ipAddress.startsWith(subnetScope.replace(/\.$/, ''));
				if (!subnetMatch) continue;
			}

			const candidateUsername = decryptSecret(profile.usernameEncrypted);
			if (!candidateUsername) continue;
			effectiveUsername = candidateUsername;
			effectivePassword = decryptSecret(profile.passwordEncrypted);
			break;
		}
	}

	let testRes: CameraTestResult;
	if (cam.protocol === 'http_mjpeg' || cam.protocol === 'hls') {
		testRes = await testHttpStreamConnection({
			url: maskStreamUrl(targetUrl),
			username: effectiveUsername,
			password: effectivePassword,
		});
	} else {
		testRes = await testRtspConnection({
			rtspUrl: targetUrl,
			username: effectiveUsername,
			password: effectivePassword,
		});
	}

	// Optional ONVIF profile sync if ONVIF is supported and credentials exist
	if (cam.onvifSupported && cam.onvifEndpoint) {
		try {
			const onvifInfo = await fetchOnvifDeviceDetails(
				cam.onvifEndpoint,
				effectiveUsername || undefined,
				effectivePassword || undefined,
			);
			if (onvifInfo.manufacturer) cam.manufacturer = onvifInfo.manufacturer;
			if (onvifInfo.modelName) cam.modelName = onvifInfo.modelName;
			if (onvifInfo.firmwareVersion)
				cam.firmwareVersion = onvifInfo.firmwareVersion;
			if (onvifInfo.profiles.length > 0) {
				cam.streamProfiles = onvifInfo.profiles.map((p) => ({
					name: p.name,
					token: p.token,
					resolution: p.resolution,
					encoding: p.encoding,
					rtspPath: p.rtspUrl ? new URL(p.rtspUrl).pathname : undefined,
				}));
				if (!testRes.resolution && onvifInfo.profiles[0].resolution) {
					testRes.resolution = onvifInfo.profiles[0].resolution;
				}
			}
		} catch {
			// Ignore ONVIF enrichment error if RTSP already worked
		}
	}

	if (testRes.success) {
		if (!testRes.codec || !testRes.resolution) {
			const authedUrl =
				effectiveUsername || effectivePassword
					? buildAuthenticatedUrl(targetUrl, effectiveUsername, effectivePassword)
					: targetUrl;
			const probe = await inspectStreamWithFfprobe(authedUrl);
			if (probe.codec && !testRes.codec) testRes.codec = probe.codec;
			if (probe.resolution && !testRes.resolution) testRes.resolution = probe.resolution;
		}
		cam.status = 'online';
		cam.rtspSupported = cam.protocol === 'rtsp' || cam.protocol === 'onvif' ? true : cam.rtspSupported;
		if (testRes.codec) cam.codec = testRes.codec;
		if (testRes.resolution) cam.resolution = testRes.resolution;
		cam.lastSuccessfulConnection = new Date();
		cam.lastSeen = new Date();

		// Persist Vault-resolved credentials onto the camera so the streaming path
		// and later status checks reuse them without re-probing the Vault.
		if (effectiveUsername && !cam.hasCredentials) {
			cam.credentialsReference = {
				usernameEncrypted: encryptSecret(effectiveUsername),
				passwordEncrypted: encryptSecret(effectivePassword || ''),
			};
			cam.hasCredentials = true;
		}
		if (cam.protocol === 'rtsp' || cam.protocol === 'onvif') {
			cam.authState = 'authenticated';
			cam.diagnosticCode = 'ok';
		}
	} else {
		// Check if camera host is still reachable on LAN via SDK/HTTP port or ping
		let hostReachable = false;
		for (const fp of cam.detectedPorts || []) {
			if (await probeTcpPort(cam.ipAddress, fp, 600)) {
				hostReachable = true;
				break;
			}
		}
		if (!hostReachable) {
			const p = await pingHost(cam.ipAddress, 500);
			hostReachable = p.alive;
		}
		cam.status = hostReachable ? 'online' : 'offline';
		if (cam.protocol === 'rtsp' || cam.protocol === 'onvif') {
			cam.rtspSupported = false;
		}
		if (hostReachable) cam.lastSeen = new Date();
	}
	cam.lastTestResult = {
		success: testRes.success,
		message: testRes.message,
		latencyMs: testRes.latencyMs,
		codec: testRes.codec,
		resolution: testRes.resolution,
		checkedAt: new Date(),
	};
	await cam.save();

	// Note: buildAuthenticatedUrl is never returned to client
	void buildAuthenticatedUrl;
	return testRes;
}
