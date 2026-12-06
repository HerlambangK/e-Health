import crypto from 'node:crypto';
import net from 'node:net';

export interface EncryptedPayload {
	ciphertext: string;
	iv: string;
	authTag: string;
	keyVersion: string;
}

const SECRET_KEYS_TO_REDACT = new Set([
	'password',
	'passwordencrypted',
	'rtspurlencrypted',
	'credentialsreference',
	'token',
	'secret',
	'apikey',
	'authorization',
	'x-network-agent-token',
]);

function getMasterEncryptionKey(): Buffer {
	let rawSecret = process.env.CAMERA_SECRET_KEY || process.env.AUTH_SECRET || '';
	if (!rawSecret) {
		try {
			const config = useRuntimeConfig();
			rawSecret = config?.auth?.secret || '';
		} catch {
			// Fallback when running in isolated test environment without Nitro context
		}
	}
	if (!rawSecret) {
		rawSecret = 'ehealth-dev-only-camera-secret-do-not-use-in-prod';
	}
	return crypto.createHash('sha256').update(rawSecret).digest();
}

/**
 * Encrypts sensitive strings (camera password, full RTSP URL with credentials)
 * using AES-256-GCM with a random 96-bit IV.
 */
export function encryptSecret(plaintext: string): EncryptedPayload {
	if (!plaintext) {
		return { ciphertext: '', iv: '', authTag: '', keyVersion: 'v1' };
	}
	const key = getMasterEncryptionKey();
	const iv = crypto.randomBytes(12);
	const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
	const encrypted = Buffer.concat([
		cipher.update(plaintext, 'utf8'),
		cipher.final(),
	]);
	const authTag = cipher.getAuthTag();
	return {
		ciphertext: encrypted.toString('base64'),
		iv: iv.toString('base64'),
		authTag: authTag.toString('base64'),
		keyVersion: 'v1',
	};
}

/**
 * Decrypts AES-256-GCM encrypted payload on the backend only.
 */
export function decryptSecret(payload?: EncryptedPayload | null): string {
	if (!payload || !payload.ciphertext || !payload.iv || !payload.authTag) {
		return '';
	}
	const key = getMasterEncryptionKey();
	const decipher = crypto.createDecipheriv(
		'aes-256-gcm',
		key,
		Buffer.from(payload.iv, 'base64'),
	);
	decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
	const decrypted = Buffer.concat([
		decipher.update(Buffer.from(payload.ciphertext, 'base64')),
		decipher.final(),
	]);
	return decrypted.toString('utf8');
}

export function ipToInt(ip: string): number {
	const parts = ip.split('.').map(Number);
	return (
		((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
	);
}

export function intToIp(num: number): string {
	return [
		(num >>> 24) & 255,
		(num >>> 16) & 255,
		(num >>> 8) & 255,
		num & 255,
	].join('.');
}

/**
 * Checks if an IPv4 address belongs to private/internal LAN ranges (RFC1918, loopback, CGNAT)
 * while strictly blocking cloud metadata link-local addresses (169.254.x.x).
 */
export function isPrivateLanIp(ip: string): boolean {
	if (net.isIPv4(ip) === false) return false;
	const parts = ip.split('.').map(Number);
	if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) {
		return false;
	}
	const [a, b] = parts;
	// Strictly block AWS/GCP/Azure metadata and link-local 169.254.0.0/16
	if (a === 169 && b === 254) return false;
	// 10.0.0.0/8
	if (a === 10) return true;
	// 172.16.0.0/12
	if (a === 172 && b >= 16 && b <= 31) return true;
	// 192.168.0.0/16
	if (a === 192 && b === 168) return true;
	// 100.64.0.0/10 (Carrier-grade NAT / Tailscale / WireGuard overlay)
	if (a === 100 && b >= 64 && b <= 127) return true;
	// Loopback 127.0.0.1 for local dev testing only
	if (a === 127) return true;
	return false;
}

export interface ParsedCidr {
	cidr: string;
	networkIp: string;
	broadcastIp: string;
	prefix: number;
	hostCount: number;
	hosts: string[];
}

/**
 * Parses and strictly validates an IPv4 CIDR subnet.
 * Restricts range to private LAN ranges and prefix /20../32 (max 4094 usable hosts)
 * to support enterprise/hospital /21 VLANs while preventing network DoS.
 */
export function parseSafeLanCidr(rawCidr: string): ParsedCidr {
	const cleaned = (rawCidr || '').trim();
	const match = cleaned.match(/^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/);
	if (!match) {
		throw new Error('Format subnet/CIDR tidak valid. Contoh yang benar: 192.168.1.0/24');
	}

	const [, baseIp, prefixStr] = match;
	const prefix = Number(prefixStr);
	if (net.isIPv4(baseIp) === false) {
		throw new Error(`Alamat IP tidak valid: ${baseIp}`);
	}
	if (!isPrivateLanIp(baseIp)) {
		throw new Error(
			`Keamanan: Subnet ${cleaned} berada di luar jaringan lokal privat (RFC1918). Pemindaian jaringan eksternal diblokir.`,
		);
	}
	if (prefix < 20 || prefix > 32) {
		throw new Error(
			'Ukuran subnet dibatasi antara /20 hingga /32 (maksimal 4094 host per pemindaian).',
		);
	}

	const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
	const ipInt = ipToInt(baseIp);
	const networkInt = (ipInt & mask) >>> 0;
	const broadcastInt = (networkInt | ~mask) >>> 0;

	const hosts: string[] = [];
	if (prefix === 32) {
		hosts.push(intToIp(networkInt));
	} else if (prefix === 31) {
		hosts.push(intToIp(networkInt), intToIp(broadcastInt));
	} else {
		for (let curr = networkInt + 1; curr < broadcastInt; curr++) {
			hosts.push(intToIp(curr >>> 0));
		}
	}

	return {
		cidr: `${intToIp(networkInt)}/${prefix}`,
		networkIp: intToIp(networkInt),
		broadcastIp: intToIp(broadcastInt),
		prefix,
		hostCount: hosts.length,
		hosts,
	};
}

export function isIpInCidr(ip: string, cidr: string): boolean {
	try {
		if (!net.isIPv4(ip)) return false;
		const parsed = parseSafeLanCidr(cidr);
		const ipInt = ipToInt(ip);
		const netInt = ipToInt(parsed.networkIp);
		const bcastInt = ipToInt(parsed.broadcastIp);
		return ipInt >= netInt && ipInt <= bcastInt;
	} catch {
		return false;
	}
}

/**
 * Strips any embedded credentials from an RTSP/HTTP URL so credentials are NEVER shown in UI, logs, or API responses.
 */
export function maskStreamUrl(rawUrl: string): string {
	if (!rawUrl) return '';
	try {
		const u = new URL(rawUrl);
		u.username = '';
		u.password = '';
		return u.toString();
	} catch {
		// Fallback regex strip for user:pass@
		return rawUrl.replace(/(rtsp|rtsps|http|https):\/\/[^/@\s]+@/gi, '$1://');
	}
}

/**
 * Validates an RTSP / HTTP camera stream URL against SSRF and shell injection.
 */
export function validateCameraStreamUrl(
	rawUrl: string,
	expectedIp?: string,
): { valid: boolean; reason?: string; parsed?: URL } {
	if (!rawUrl || typeof rawUrl !== 'string') {
		return { valid: false, reason: 'URL stream wajib diisi' };
	}

	// Reject shell metacharacters or control bytes to prevent ffmpeg/process injection
	if (/[\s\r\n;|&$`><"'\\]/.test(rawUrl)) {
		return {
			valid: false,
			reason: 'URL stream mengandung karakter terlarang',
		};
	}

	let parsed: URL;
	try {
		parsed = new URL(rawUrl);
	} catch {
		return { valid: false, reason: 'Format URL stream tidak valid' };
	}

	const allowedProtocols = new Set(['rtsp:', 'rtsps:', 'http:', 'https:']);
	if (!allowedProtocols.has(parsed.protocol)) {
		return {
			valid: false,
			reason: `Protokol tidak didukung (${parsed.protocol}). Gunakan rtsp, rtsps, http, atau https.`,
		};
	}

	const hostname = parsed.hostname;
	if (!net.isIPv4(hostname)) {
		return {
			valid: false,
			reason:
				'SSRF Protection: Target kamera harus berupa IPv4 jaringan lokal yang valid',
		};
	}

	if (!isPrivateLanIp(hostname)) {
		return {
			valid: false,
			reason:
				'SSRF Protection: Alamat IP target berada di luar jaringan lokal (RFC1918) atau termasuk IP metadata terlarang',
		};
	}

	if (expectedIp && hostname !== expectedIp) {
		return {
			valid: false,
			reason: `Host pada URL (${hostname}) tidak sesuai dengan IP kamera terdaftar (${expectedIp})`,
		};
	}

	return { valid: true, parsed };
}

/**
 * Injects username/password into RTSP/HTTP URL on backend only right before connecting.
 */
export function buildAuthenticatedUrl(
	baseUrl: string,
	username?: string,
	password?: string,
): string {
	const u = new URL(baseUrl);
	if (username) {
		u.username = username;
		if (password) {
			u.password = password;
		}
	}
	return u.toString();
}

/**
 * Deeply redacts any sensitive fields before saving audit logs or returning error metadata.
 */
export function redactSensitiveFields<T>(input: T): T {
	if (input === null || input === undefined || typeof input !== 'object') {
		return input;
	}
	if (Array.isArray(input)) {
		return input.map((item) => redactSensitiveFields(item)) as unknown as T;
	}
	const out: Record<string, any> = {};
	for (const [k, v] of Object.entries(input as Record<string, any>)) {
		if (SECRET_KEYS_TO_REDACT.has(k.toLowerCase())) {
			out[k] = '[REDACTED]';
		} else if (typeof v === 'string' && /:\/\/[^/@\s]+:[^/@\s]+@/i.test(v)) {
			out[k] = maskStreamUrl(v);
		} else if (typeof v === 'object') {
			out[k] = redactSensitiveFields(v);
		} else {
			out[k] = v;
		}
	}
	return out as T;
}

export function hashAgentToken(token: string): string {
	return crypto.createHash('sha256').update(token).digest('hex');
}
