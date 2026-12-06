import { execFile, spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import CctvCamera, {
	type ICctvCamera,
	type ICctvCredentialsRef,
	type EncryptedPayload,
} from '~/server/models/CctvCamera';
import CameraCredentialProfile from '~/server/models/CameraCredentialProfile';
import {
	buildAuthenticatedUrl,
	decryptSecret,
	encryptSecret,
	isIpInCidr,
	validateCameraStreamUrl,
} from '~/server/utils/network-security';

const execFileAsync = promisify(execFile);

const HLS_STREAM_BASE_DIR = '/tmp/ehealth-cctv-hls';
const HLS_IDLE_TIMEOUT_MS = 90_000;
const activeHlsProcesses = new Map<
	string,
	{ proc: ChildProcess; lastAccessedAt: number }
>();

const binaryPathCache = new Map<'ffmpeg' | 'ffprobe', string | null>();

// A single FFmpeg HLS transcoder is shared by every viewer of a given camera.
// Without this, each viewer opened its own transcoder writing to the same
// playlist/segment files in the shared HLS directory and they corrupted each
// other. Concurrent requests for the same camera therefore await the same
// startup promise instead of spawning a second process.
const hlsStartupPromises = new Map<string, Promise<void>>();

async function detectMediaBinary(
	binary: 'ffmpeg' | 'ffprobe',
): Promise<string | null> {
	if (binaryPathCache.has(binary)) {
		return binaryPathCache.get(binary) ?? null;
	}
	const candidates = [
		binary,
		`/opt/homebrew/bin/${binary}`,
		`/usr/local/bin/${binary}`,
		`/usr/bin/${binary}`,
	];
	for (const bin of candidates) {
		try {
			await execFileAsync(bin, ['-version'], { timeout: 1500 });
			binaryPathCache.set(binary, bin);
			return bin;
		} catch {
			// continue checking
		}
	}
	binaryPathCache.set(binary, null);
	return null;
}

export function detectFfmpegBinary(): Promise<string | null> {
	return detectMediaBinary('ffmpeg');
}

export function detectFfprobeBinary(): Promise<string | null> {
	return detectMediaBinary('ffprobe');
}

export interface StreamProbeMediaInfo {
	codec?: string;
	resolution?: string;
	fps?: string;
	inspectedBy: 'ffprobe' | 'none';
}

/**
 * Minimal RTSP DESCRIBE probe used to determine whether a credential set is
 * accepted by a camera.
 *
 * Declared locally rather than imported from `camera-connection.service` to
 * avoid a circular import — that module already imports this one.
 *
 * When `credentials` is omitted the probe reports `auth_required` on a 401
 * challenge instead of attempting authentication.
 */
export function rtspProbe(
	ip: string,
	port: number,
	streamUrl: string,
	credentials?: { username: string; password: string },
	timeoutMs = 2800,
): Promise<'ok' | 'auth_required' | 'auth_failed' | 'error'> {
	return new Promise((resolve) => {
		const socket = new net.Socket();
		let buffer = '';
		let settled = false;
		let authAttempted = false;

		const finish = (result: 'ok' | 'auth_required' | 'auth_failed' | 'error') => {
			if (settled) return;
			settled = true;
			try {
				socket.destroy();
			} catch {
				// ignore
			}
			resolve(result);
		};

		const sendDescribe = (authHeader?: string) => {
			authAttempted = Boolean(authHeader);
			const lines = [
				`DESCRIBE ${streamUrl} RTSP/1.0`,
				`CSeq: ${authHeader ? 2 : 1}`,
				'Accept: application/sdp',
				'User-Agent: eHealth-CCTV/1.0',
			];
			if (authHeader) lines.push(`Authorization: ${authHeader}`);
			socket.write(`${lines.join('\r\n')}\r\n\r\n`);
		};

		socket.setTimeout(timeoutMs);
		socket.on('timeout', () => finish('error'));
		socket.on('error', () => finish('error'));
		socket.connect(port, ip, () => sendDescribe());

		socket.on('data', (chunk) => {
			buffer += chunk.toString('utf8');
			const statusMatch = buffer.match(/^RTSP\/1\.\d\s+(\d{3})/m);
			if (!statusMatch) return;
			const status = Number(statusMatch[1]);

			if (status >= 200 && status < 300) {
				finish('ok');
				return;
			}

			if (status === 401 || status === 403) {
				if (authAttempted) {
					finish('auth_failed');
					return;
				}
				if (!credentials?.username) {
					finish('auth_required');
					return;
				}

				const wwwAuth =
					buffer.match(/^WWW-Authenticate:\s*(.+)$/im)?.[1]?.trim() || '';
				buffer = '';

				if (/^Digest/i.test(wwwAuth)) {
					const realm = wwwAuth.match(/realm="([^"]+)"/i)?.[1] || '';
					const nonce = wwwAuth.match(/nonce="([^"]+)"/i)?.[1] || '';
					const qop = wwwAuth.match(/qop="([^"]+)"/i)?.[1] || '';
					const md5 = (v: string) =>
						crypto.createHash('md5').update(v).digest('hex');
					const ha1 = md5(`${credentials.username}:${realm}:${credentials.password}`);
					const ha2 = md5(`DESCRIBE:${streamUrl}`);
					if (qop.includes('auth')) {
						const nc = '00000001';
						const cnonce = crypto.randomBytes(8).toString('hex');
						const response = md5(`${ha1}:${nonce}:${nc}:${cnonce}:auth:${ha2}`);
						sendDescribe(
							`Digest username="${credentials.username}", realm="${realm}", nonce="${nonce}", uri="${streamUrl}", qop=auth, nc=${nc}, cnonce="${cnonce}", response="${response}"`,
						);
					} else {
						const response = md5(`${ha1}:${nonce}:${ha2}`);
						sendDescribe(
							`Digest username="${credentials.username}", realm="${realm}", nonce="${nonce}", uri="${streamUrl}", response="${response}"`,
						);
					}
				} else {
					const token = Buffer.from(
						`${credentials.username}:${credentials.password}`,
					).toString('base64');
					sendDescribe(`Basic ${token}`);
				}
				return;
			}

			// Unsupported path / method — not a credential failure.
			finish('error');
		});
	});
}

/**
 * Inspects live RTSP/HTTP stream codec & resolution via `ffprobe` (shell: false)
 * without exposing URLs or credentials to the browser.
 */
export async function inspectStreamWithFfprobe(
	authenticatedStreamUrl: string,
	timeoutMs = 4500,
): Promise<StreamProbeMediaInfo> {
	const validation = validateCameraStreamUrl(authenticatedStreamUrl);
	if (!validation.valid) {
		return { inspectedBy: 'none' };
	}

	const ffprobePath = await detectFfprobeBinary();
	if (!ffprobePath) {
		return { inspectedBy: 'none' };
	}

	try {
		const { stdout } = await execFileAsync(
			ffprobePath,
			[
				'-v',
				'error',
				'-rtsp_transport',
				'tcp',
				'-select_streams',
				'v:0',
				'-show_entries',
				'stream=codec_name,width,height,r_frame_rate',
				'-of',
				'json',
				authenticatedStreamUrl,
			],
			{ timeout: timeoutMs },
		);
		const parsed = JSON.parse(stdout || '{}');
		const stream = parsed?.streams?.[0];
		if (!stream) return { inspectedBy: 'none' };
		const codec = stream.codec_name ? String(stream.codec_name).toUpperCase() : undefined;
		const resolution =
			stream.width && stream.height ? `${stream.width}x${stream.height}` : undefined;
		return {
			codec,
			resolution,
			fps: stream.r_frame_rate,
			inspectedBy: 'ffprobe',
		};
	} catch {
		return { inspectedBy: 'none' };
	}
}

export async function getStreamingGatewayCapabilities() {
	const ffmpegPath = await detectFfmpegBinary();
	const mediamtxApiUrl = process.env.MEDIAMTX_API_URL || 'http://127.0.0.1:9997';
	const mediamtxWhepBase =
		process.env.MEDIAMTX_WHEP_URL || 'http://127.0.0.1:8889';

	let mediamtxAvailable = false;
	try {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), 900);
		const res = await fetch(`${mediamtxApiUrl}/v3/paths/list`, {
			signal: controller.signal,
		});
		clearTimeout(timer);
		mediamtxAvailable = res.ok;
	} catch {
		mediamtxAvailable = false;
	}

	return {
		mediamtxAvailable,
		mediamtxApiUrl,
		mediamtxWhepBase,
		ffmpegAvailable: Boolean(ffmpegPath),
		ffmpegPath,
		ffprobeAvailable: Boolean(await detectFfprobeBinary()),
		preferredMode: mediamtxAvailable
			? ('webrtc' as const)
			: ffmpegPath
				? ('hls' as const)
				: ('direct_http_or_agent' as const),
		activeHlsStreams: activeHlsProcesses.size,
	};
}

/**
 * Resolves authorized credential candidates for a camera.
 *
 * Order of precedence:
 *   1. Credentials stored on the camera document itself (most specific).
 *   2. Active Credential Vault profiles whose vendorScope/subnetScope match.
 *
 * This mirrors the resolution order used by the autonomous pipeline so that a
 * credential entered once in the Vault is honoured by the live-monitoring
 * streaming path as well. Only administrator-authorized credentials are ever
 * considered — the codebase never falls back to vendor default passwords.
 */
function resolveCredentialCandidates(
	cam: Pick<ICctvCamera, 'manufacturer' | 'ipAddress'> & {
		hasCredentials?: boolean;
		credentialsReference?: ICctvCredentialsRef;
	},
	vaultProfiles: Array<{
		_id: unknown;
		label?: string;
		vendorScope?: string;
		subnetScope?: string;
		usernameEncrypted?: EncryptedPayload;
		passwordEncrypted?: EncryptedPayload;
	}>,
): Array<{
	source: 'camera' | 'vault';
	vaultId?: string;
	label?: string;
	username: string;
	password: string;
}> {
	const candidates: Array<{
		source: 'camera' | 'vault';
		vaultId?: string;
		label?: string;
		username: string;
		password: string;
	}> = [];

	if (cam.credentialsReference) {
		const username = decryptSecret(cam.credentialsReference.usernameEncrypted);
		const password = decryptSecret(cam.credentialsReference.passwordEncrypted);
		if (username) {
			candidates.push({ source: 'camera', label: 'Kamera', username, password });
		}
	}

	const manufacturer = (cam.manufacturer || '').toLowerCase();
	for (const profile of vaultProfiles) {
		const vendorScope = (profile.vendorScope || 'all').toLowerCase();
		const vendorMatch =
			vendorScope === 'all' ||
			(manufacturer &&
				(manufacturer.includes(vendorScope) || vendorScope.includes(manufacturer)));

		let subnetMatch = true;
		const subnetScope = (profile.subnetScope || 'all').trim();
		if (subnetScope && subnetScope !== 'all') {
			// Accept either an explicit CIDR or a subnet prefix such as "192.168.1.0"
			subnetMatch = subnetScope.includes('/')
				? isIpInCidr(cam.ipAddress, subnetScope)
				: cam.ipAddress.startsWith(subnetScope.replace(/\.$/, ''));
		}

		if (!vendorMatch || !subnetMatch) continue;

		const username = decryptSecret(profile.usernameEncrypted);
		if (!username) continue;
		candidates.push({
			source: 'vault',
			vaultId: String(profile._id),
			label: profile.label,
			username,
			password: decryptSecret(profile.passwordEncrypted),
		});
	}

	return candidates;
}

/**
 * Returns the camera stream source together with the first credential set that
 * the camera actually accepts. When no credential is needed the camera is
 * treated as openly accessible. The returned authenticated URL is only ever
 * consumed by server-side gateways (MediaMTX/FFmpeg) and is never sent to the
 * browser.
 */
export async function getAuthorizedCameraStreamSource(cameraId: string) {
	const cam = await CctvCamera.findById(cameraId).select(
		'+rtspUrlEncrypted +credentialsReference',
	);
	if (!cam) {
		throw new Error('Kamera CCTV tidak ditemukan');
	}
	if (!cam.monitoringEnabled) {
		throw new Error(
			'Monitoring kamera ini sedang dinonaktifkan oleh Administrator',
		);
	}

	const rawDecryptedUrl = decryptSecret(cam.rtspUrlEncrypted);

	const fallbackUrl =
		cam.protocol === 'http_mjpeg' || cam.protocol === 'hls'
			? `http://${cam.ipAddress}:${cam.httpPort || 80}${cam.streamPath || '/video'}`
			: `rtsp://${cam.ipAddress}:${cam.port || 554}${cam.streamPath || '/stream1'}`;

	const baseUrl = rawDecryptedUrl || fallbackUrl;
	const check = validateCameraStreamUrl(baseUrl, cam.ipAddress);
	if (!check.valid) {
		throw new Error(check.reason || 'Stream URL ditolak kebijakan keamanan');
	}

	const vaultProfiles = await CameraCredentialProfile.find({ isActive: true })
		.select('+usernameEncrypted +passwordEncrypted')
		.sort({ priority: 1 })
		.lean();

	const candidates = resolveCredentialCandidates(cam, vaultProfiles as any);

	// Establish which credential set (if any) is actually accepted. Stored
	// credentials that now fail are treated as stale and the Vault is consulted
	// as a fallback rather than blocking playback outright.
	let authenticatedUrl = baseUrl;
	let credentialSource: 'camera' | 'vault' | 'none' = 'none';
	let credentialLabel: string | undefined;
	let credentialOutcome: 'not_required' | 'accepted' | 'rejected' | 'absent' =
		'absent';
	let activeUsername = '';
	let activePassword = '';

	if (cam.protocol === 'rtsp' || cam.protocol === 'onvif') {
		const port = cam.port || 554;
		const openProbe = await rtspProbe(cam.ipAddress, port, baseUrl);

		if (openProbe === 'ok') {
			credentialOutcome = 'not_required';
		} else if (openProbe === 'auth_required' || openProbe === 'auth_failed') {
			for (const candidate of candidates) {
				const probe = await rtspProbe(cam.ipAddress, port, baseUrl, {
					username: candidate.username,
					password: candidate.password,
				});
				if (probe === 'ok') {
					activeUsername = candidate.username;
					activePassword = candidate.password;
					credentialSource = candidate.source;
					credentialLabel = candidate.label;
					credentialOutcome = 'accepted';
					authenticatedUrl = buildAuthenticatedUrl(
						baseUrl,
						candidate.username,
						candidate.password,
					);
					if (candidate.source === 'vault' && candidate.vaultId) {
						await CameraCredentialProfile.updateOne(
							{ _id: candidate.vaultId },
							{ $set: { lastUsedAt: new Date() } },
						).catch(() => undefined);
					}
					break;
				}
				credentialOutcome = 'rejected';
			}
		} else {
			// Unreachable host or unsupported stream path — the caller surfaces a
			// precise diagnostic from the caller-side TCP probe.
			credentialOutcome = 'absent';
		}
	} else {
		// HTTP MJPEG / HLS endpoints authenticate with HTTP Basic; apply the first
		// available credential set without a pre-flight probe.
		const candidate = candidates[0];
		if (candidate) {
			activeUsername = candidate.username;
			activePassword = candidate.password;
			credentialSource = candidate.source;
			credentialLabel = candidate.label;
			credentialOutcome = 'accepted';
			authenticatedUrl = buildAuthenticatedUrl(
				baseUrl,
				candidate.username,
				candidate.password,
			);
		}
	}

	// Persist a resolved Vault credential onto the camera so subsequent status
	// checks and probes stop reporting "authentication required".
	if (
		credentialOutcome === 'accepted' &&
		credentialSource === 'vault' &&
		activeUsername &&
		!cam.hasCredentials
	) {
		await CctvCamera.updateOne(
			{ _id: cam._id },
			{
				$set: {
					credentialsReference: {
						usernameEncrypted: encryptSecret(activeUsername),
						passwordEncrypted: encryptSecret(activePassword || ''),
					},
					hasCredentials: true,
					authState: 'authenticated',
					diagnosticCode: 'ok',
				},
			},
		).catch(() => undefined);
	}

	return {
		camera: cam,
		baseUrl,
		authenticatedUrl,
		username: activeUsername,
		password: activePassword,
		credentialSource,
		credentialLabel,
		credentialOutcome,
	};
}

/**
 * Determines the best playback mode for a camera.
 *
 * WebRTC (MediaMTX) gives the lowest latency but relays the camera's native
 * codec untouched — and browsers do not decode H.265/HEVC over WebRTC. Passing
 * an HEVC source through WebRTC therefore yields a connected session with a
 * black screen. FFmpeg HLS transcodes to H.264, so HEVC sources are routed
 * there instead.
 */
export async function resolvePreferredPlaybackMode(options: {
	capabilities: Awaited<ReturnType<typeof getStreamingGatewayCapabilities>>;
	codec?: string;
	authenticatedStreamUrl: string;
}): Promise<{
	mode: 'webrtc' | 'hls' | 'unsupported';
	codec?: string;
	transcodesToH264?: boolean;
	reason?: string;
}> {
	const { capabilities, authenticatedStreamUrl } = options;
	let codec = options.codec;

	// When MediaMTX is unavailable the decision is already HLS, so skip the
	// codec probe entirely — it costs several seconds on a live RTSP source.
	const choiceMatters = capabilities.mediamtxAvailable && capabilities.ffmpegAvailable;

	if (choiceMatters && !codec && capabilities.ffprobeAvailable) {
		const probe = await inspectStreamWithFfprobe(authenticatedStreamUrl);
		codec = probe.codec;
	}

	const isHevc = /H\.?265|HEVC/i.test(codec || '');

	if (capabilities.ffmpegAvailable && isHevc) {
		return {
			mode: 'hls',
			codec,
			transcodesToH264: true,
			reason: 'hevc_transcode_required',
		};
	}
	if (capabilities.mediamtxAvailable) {
		return { mode: 'webrtc', codec };
	}
	if (capabilities.ffmpegAvailable) {
		return { mode: 'hls', codec, transcodesToH264: isHevc };
	}
	return { mode: 'unsupported', codec };
}

/**
 * Ensures a MediaMTX path is registered and reflects the current authenticated
 * source URL.
 *
 * MediaMTX persists paths added through the Control API, and `add` returns
 * "path already exists" for an existing name, so the patch is required to keep
 * a previously registered camera from staying pinned to a stale URL (and stale
 * credentials).
 */
export async function ensureMediaMtxPath(
	cameraId: string,
	authenticatedRtspUrl: string,
	mediamtxApiUrl: string,
): Promise<string> {
	const pathName = `cam_${cameraId}`;
	const body = JSON.stringify({
		source: authenticatedRtspUrl,
		sourceOnDemand: true,
		sourceOnDemandStartTimeout: '10s',
		sourceOnDemandCloseAfter: '30s',
		rtspTransport: 'tcp',
	});

	const addRes = await fetch(
		`${mediamtxApiUrl}/v3/config/paths/add/${encodeURIComponent(pathName)}`,
		{
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body,
		},
	);

	if (addRes.ok) {
		return pathName;
	}

	// Path already registered (or add otherwise rejected) — force it to match the
	// freshly resolved source so on-demand pulls use valid credentials.
	const patchRes = await fetch(
		`${mediamtxApiUrl}/v3/config/paths/patch/${encodeURIComponent(pathName)}`,
		{
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body,
		},
	);

	if (!patchRes.ok) {
		const detail = await patchRes.text().catch(() => '');
		throw new Error(
			`MediaMTX menolak konfigurasi path ${pathName} (HTTP ${patchRes.status})${
				detail ? `: ${detail.slice(0, 200)}` : ''
			}`,
		);
	}

	return pathName;
}

/**
 * Ensures an FFmpeg RTSP -> HLS background transcoder is running for the camera.
 *
 * `codecHint` should be the codec previously probed for the camera. When it is
 * missing (the common case when `ffprobe` was never installed) the stream is
 * inspected live so H.265/HEVC sources are transcoded instead of being copied
 * into an MPEG-TS segment that browsers cannot decode.
 */
export async function ensureHlsStreamStarted(
	cameraId: string,
	authenticatedRtspUrl: string,
	codecHint?: string,
): Promise<{ playlistPath: string; dir: string }> {
	const ffmpegPath = await detectFfmpegBinary();
	if (!ffmpegPath) {
		throw new Error(
			'Streaming Gateway membutuhkan FFmpeg atau MediaMTX di server untuk mengubah RTSP menjadi WebRTC/HLS. Silakan install ffmpeg atau gunakan LAN Gateway Agent.',
		);
	}

	const dir = path.join(HLS_STREAM_BASE_DIR, cameraId);
	const playlistPath = path.join(dir, 'index.m3u8');
	await fs.mkdir(dir, { recursive: true });

	const existing = activeHlsProcesses.get(cameraId);
	if (existing && !existing.proc.killed) {
		existing.lastAccessedAt = Date.now();
		return { playlistPath, dir };
	}

	// Another viewer is already starting the transcoder for this camera — wait
	// for it instead of spawning a competing process on the same files.
	const inFlight = hlsStartupPromises.get(cameraId);
	if (inFlight) {
		await inFlight;
		const started = activeHlsProcesses.get(cameraId);
		if (started && !started.proc.killed) {
			started.lastAccessedAt = Date.now();
			return { playlistPath, dir };
		}
	}

	const startup = startHlsTranscoder({
		cameraId,
		authenticatedRtspUrl,
		codecHint,
		ffmpegPath,
		dir,
		playlistPath,
	});
	hlsStartupPromises.set(cameraId, startup);
	try {
		await startup;
	} finally {
		hlsStartupPromises.delete(cameraId);
	}
	return { playlistPath, dir };
}

async function startHlsTranscoder(options: {
	cameraId: string;
	authenticatedRtspUrl: string;
	codecHint?: string;
	ffmpegPath: string;
	dir: string;
	playlistPath: string;
}): Promise<void> {
	const { cameraId, authenticatedRtspUrl, codecHint, ffmpegPath, dir, playlistPath } =
		options;

	// Resolve the source codec: prefer the caller's hint, then the stored record,
	// and finally inspect the live stream so H.265 is never passed through.
	let codec = codecHint;
	if (!codec) {
		const camera = await CctvCamera.findById(cameraId).select('codec').lean();
		codec = camera?.codec || undefined;
	}
	if (!codec) {
		const probe = await inspectStreamWithFfprobe(authenticatedRtspUrl);
		codec = probe.codec;
	}
	const needsH264Transcode = /H\.?265|HEVC/i.test(codec || '');

	// Sanitized argv array, shell: false to guarantee zero command injection
	const args = [
		'-rtsp_transport',
		'tcp',
		'-i',
		authenticatedRtspUrl,
		'-fflags',
		'nobuffer',
		'-flags',
		'low_delay',
		...(needsH264Transcode
			? [
					'-c:v',
					'libx264',
					'-preset',
					'ultrafast',
					'-tune',
					'zerolatency',
					'-g',
					'30',
					'-pix_fmt',
					'yuv420p',
				]
			: ['-c:v', 'copy']),
		'-an',
		'-f',
		'hls',
		'-hls_time',
		'1',
		'-hls_list_size',
		'4',
		'-hls_flags',
		'delete_segments+append_list+omit_endlist',
		// Keep segment/playlist references relative so the playlist can be served
		// through /api/cctv/cameras/:id/hls/<file> and resolved by the browser.
		'-hls_base_url',
		'',
		'-hls_segment_filename',
		path.join(dir, 'segment_%d.ts'),
		playlistPath,
	];

	const proc = spawn(ffmpegPath, args, {
		shell: false,
		stdio: ['ignore', 'ignore', 'pipe'],
	});

	const entry = { proc, lastAccessedAt: Date.now() };
	activeHlsProcesses.set(cameraId, entry);

	// Capture the tail of FFmpeg's stderr so a hard failure (wrong credentials,
	// unreachable host, unsupported stream path) is reported to the operator
	// instead of silently timing out.
	let stderrTail = '';
	proc.stderr?.on('data', (chunk: Buffer) => {
		stderrTail = (stderrTail + chunk.toString('utf8')).slice(-1200);
	});

	let exited = false;
	let exitCode: number | null = null;
	proc.on('exit', (code) => {
		exited = true;
		exitCode = code;
		activeHlsProcesses.delete(cameraId);

		// Auto-recover: a camera that drops off the LAN briefly would otherwise
		// leave the tile frozen on "stream stopped" until the page was reloaded.
		// Restart only while the stream is still being watched.
		if (code !== 0 && Date.now() - entry.lastAccessedAt < HLS_IDLE_TIMEOUT_MS) {
			setTimeout(() => {
				if (activeHlsProcesses.has(cameraId)) return;
				void ensureHlsStreamStarted(cameraId, authenticatedRtspUrl, codec).catch(
					() => undefined,
				);
			}, 3000).unref();
		}
	});

	// A stale playlist from a previous session must not be mistaken for success.
	const startedAt = Date.now();
	const initialPlaylistExists = await fs
		.access(playlistPath)
		.then(() => true)
		.catch(() => false);

	// Wait briefly (up to 5s) for a fresh index.m3u8 generation
	const deadline = Date.now() + 5000;
	while (Date.now() < deadline) {
		if (exited) break;
		try {
			const stat = await fs.stat(playlistPath);
			if (!initialPlaylistExists || stat.mtimeMs >= startedAt - 1000) {
				return;
			}
		} catch {
			// playlist not written yet
		}
		await new Promise((r) => setTimeout(r, 250));
	}

	if (exited && exitCode !== 0) {
		const hint = stderrTail
			.split('\n')
			.filter((line) => /error|401|unauthorized|refused|timed out|invalid/i.test(line))
			.slice(-3)
			.join(' | ');
		throw new Error(
			`FFmpeg menghentikan stream kamera (exit code ${exitCode}).${
				hint ? ` Detail: ${hint.slice(0, 300)}` : ''
			}`,
		);
	}

	if (!(await fs.access(playlistPath).then(() => true).catch(() => false))) {
		throw new Error(
			`Playlist HLS belum terbentuk setelah 5 detik. Periksa kredensial, stream path, dan codec kamera.${
				stderrTail
					? ` Detail FFmpeg: ${stderrTail.split('\n').slice(-3).join(' | ').slice(0, 300)}`
					: ''
			}`,
		);
	}
}

export function stopCameraStreamProcess(cameraId: string) {
	const entry = activeHlsProcesses.get(cameraId);
	if (entry) {
		try {
			entry.proc.kill('SIGTERM');
		} catch {
			// ignore
		}
		activeHlsProcesses.delete(cameraId);
	}
}

/**
 * Marks an HLS stream as still being watched.
 *
 * The idle reaper below terminates streams that have not been touched for 90
 * seconds. The browser polls the playlist and segments continuously while a
 * tile is on screen, but it does not re-invoke the stream endpoint — without
 * this the reaper killed an actively-watched stream roughly 90 seconds into
 * playback and the live view froze.
 */
export function touchCameraStream(cameraId: string) {
	const entry = activeHlsProcesses.get(cameraId);
	if (entry && !entry.proc.killed) {
		entry.lastAccessedAt = Date.now();
		return true;
	}
	return false;
}

/**
 * True when an FFmpeg HLS transcoder is currently feeding this camera.
 */
export function isCameraStreamActive(cameraId: string): boolean {
	const entry = activeHlsProcesses.get(cameraId);
	return Boolean(entry && !entry.proc.killed);
}

export function getSafeHlsDir(cameraId: string): string {
	const sanitized = cameraId.replace(/[^a-zA-Z0-9_-]/g, '');
	return path.join(HLS_STREAM_BASE_DIR, sanitized);
}

// Reap idle HLS streams every 60 seconds
setInterval(() => {
	const now = Date.now();
	for (const [camId, entry] of activeHlsProcesses.entries()) {
		if (now - entry.lastAccessedAt > HLS_IDLE_TIMEOUT_MS) {
			stopCameraStreamProcess(camId);
		}
	}
}, 60_000).unref();
