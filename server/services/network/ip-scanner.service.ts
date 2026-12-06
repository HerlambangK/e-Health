import { execFile } from 'node:child_process';
import dns from 'node:dns/promises';
import net from 'node:net';
import fs from 'node:fs/promises';
import { promisify } from 'node:util';
import type { IOpenService } from '~/server/models/NetworkDevice';
import { normalizeMacAddress } from '~/server/utils/oui-vendor';

const execFileAsync = promisify(execFile);

const DISCOVERY_TCP_PORTS: Array<{ port: number; service: string }> = [
	{ port: 554, service: 'rtsp' },
	{ port: 8554, service: 'rtsp-alt' },
	{ port: 10554, service: 'rtsp-alt-2' },
	{ port: 80, service: 'http' },
	{ port: 443, service: 'https' },
	{ port: 8080, service: 'http-alt' },
	{ port: 8000, service: 'hikvision-sdk' },
	{ port: 8899, service: 'onvif-http' },
	{ port: 2020, service: 'tapo-onvif' },
	{ port: 37777, service: 'dahua-sdk' },
	{ port: 34567, service: 'xm-dvr' },
	{ port: 22, service: 'ssh' },
	{ port: 21, service: 'ftp' },
	{ port: 53, service: 'dns' },
	{ port: 9100, service: 'jetdirect-printer' },
];

export async function pingHost(
	ip: string,
	timeoutMs = 800,
): Promise<{ alive: boolean; latencyMs?: number }> {
	const isMac = process.platform === 'darwin';
	const pingBin = isMac ? '/sbin/ping' : 'ping';
	const args = isMac
		? ['-c', '1', '-W', String(timeoutMs), ip]
		: ['-c', '1', '-W', String(Math.max(1, Math.ceil(timeoutMs / 1000))), ip];

	const start = Date.now();
	try {
		const { stdout } = await execFileAsync(pingBin, args, {
			timeout: timeoutMs + 500,
		});
		const timeMatch = stdout.match(/time[=<]([\d.]+)\s*ms/i);
		const latencyMs = timeMatch
			? Math.round(parseFloat(timeMatch[1]))
			: Date.now() - start;
		return { alive: true, latencyMs };
	} catch {
		return { alive: false };
	}
}

export function probeTcpPort(
	ip: string,
	port: number,
	timeoutMs = 450,
): Promise<boolean> {
	return new Promise((resolve) => {
		const socket = new net.Socket();
		let done = false;
		const finish = (open: boolean) => {
			if (!done) {
				done = true;
				socket.destroy();
				resolve(open);
			}
		};
		socket.setTimeout(timeoutMs);
		socket.once('connect', () => finish(true));
		socket.once('timeout', () => finish(false));
		socket.once('error', () => finish(false));
		socket.connect(port, ip);
	});
}

export async function scanHostPorts(
	ip: string,
	ports = DISCOVERY_TCP_PORTS,
): Promise<IOpenService[]> {
	const results = await Promise.all(
		ports.map(async (entry) => {
			const isOpen = await probeTcpPort(ip, entry.port, 420);
			if (!isOpen) return null;
			return {
				port: entry.port,
				protocol: 'tcp' as const,
				service: entry.service,
			};
		}),
	);
	return results.filter((r): r is IOpenService => r !== null);
}

/**
 * Reads local OS ARP neighbor table to map IP -> MAC Address.
 * Works on macOS (/usr/sbin/arp -an) and Linux (/proc/net/arp or arp -an).
 */
export async function readArpTableMap(): Promise<Map<string, string>> {
	const macMap = new Map<string, string>();

	// Linux /proc/net/arp fast path
	if (process.platform === 'linux') {
		try {
			const content = await fs.readFile('/proc/net/arp', 'utf8');
			for (const line of content.split('\n').slice(1)) {
				const cols = line.trim().split(/\s+/);
				if (cols.length >= 4 && cols[3] && cols[3] !== '00:00:00:00:00:00') {
					macMap.set(cols[0], normalizeMacAddress(cols[3]));
				}
			}
		} catch {
			// fallback to arp command
		}
	}

	try {
		const arpBin = process.platform === 'darwin' ? '/usr/sbin/arp' : 'arp';
		const { stdout } = await execFileAsync(arpBin, ['-an'], { timeout: 2500 });
		for (const line of stdout.split('\n')) {
			// macOS format: ? (192.168.1.1) at aa:bb:cc:dd:ee:ff on en0 ...
			const match = line.match(
				/\((\d{1,3}(?:\.\d{1,3}){3})\)\s+at\s+([0-9a-fA-F:]+)/,
			);
			if (match && match[2] !== '(incomplete)') {
				const mac = normalizeMacAddress(match[2]);
				if (mac !== 'FF:FF:FF:FF:FF:FF' && mac !== '00:00:00:00:00:00') {
					macMap.set(match[1], mac);
				}
			}
		}
	} catch {
		// Ignore if arp binary not permitted inside restricted serverless container
	}

	return macMap;
}

export async function resolveHostnameSafe(
	ip: string,
	timeoutMs = 450,
): Promise<string | undefined> {
	try {
		const result = await Promise.race([
			dns.reverse(ip),
			new Promise<string[]>((_, reject) =>
				setTimeout(() => reject(new Error('dns timeout')), timeoutMs),
			),
		]);
		return result?.[0] || undefined;
	} catch {
		return undefined;
	}
}
