import dgram from 'node:dgram';
import { spawn } from 'node:child_process';

export interface SsdpDeviceMatch {
	ipAddress: string;
	location?: string;
	server?: string;
	st?: string;
	usn?: string;
	isCameraHint: boolean;
}

/**
 * Probes local network via UPnP SSDP multicast (239.255.255.250:1900).
 */
export async function probeSsdpDiscovery(
	timeoutMs = 2000,
): Promise<SsdpDeviceMatch[]> {
	const results = new Map<string, SsdpDeviceMatch>();
	const payload = Buffer.from(
		'M-SEARCH * HTTP/1.1\r\n' +
			'HOST: 239.255.255.250:1900\r\n' +
			'MAN: "ssdp:discover"\r\n' +
			'MX: 2\r\n' +
			'ST: ssdp:all\r\n\r\n',
		'utf8',
	);

	return new Promise((resolve) => {
		const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
		let closed = false;
		const finish = () => {
			if (!closed) {
				closed = true;
				try {
					sock.close();
				} catch {
					// ignore
				}
				resolve(Array.from(results.values()));
			}
		};

		const timer = setTimeout(finish, timeoutMs);
		sock.on('error', () => {
			clearTimeout(timer);
			finish();
		});
		sock.on('message', (msg, rinfo) => {
			const raw = msg.toString('utf8');
			const location = raw.match(/^Location:\s*(.+)$/im)?.[1]?.trim();
			const server = raw.match(/^Server:\s*(.+)$/im)?.[1]?.trim();
			const st = raw.match(/^ST:\s*(.+)$/im)?.[1]?.trim();
			const usn = raw.match(/^USN:\s*(.+)$/im)?.[1]?.trim();
			const combined = `${server || ''} ${st || ''} ${usn || ''} ${location || ''}`.toLowerCase();
			const isCameraHint = /camera|ipcam|nvr|dvr|hikvision|dahua|axis|onvif|rtsp|ezviz|reolink/i.test(
				combined,
			);
			results.set(rinfo.address, {
				ipAddress: rinfo.address,
				location,
				server,
				st,
				usn,
				isCameraHint,
			});
		});

		sock.bind(0, () => {
			try {
				sock.setBroadcast(true);
				sock.setMulticastTTL(2);
				sock.send(payload, 0, payload.length, 1900, '239.255.255.250');
			} catch {
				clearTimeout(timer);
				finish();
			}
		});
	});
}

/**
 * Checks Bonjour / mDNS service types on macOS/Linux when dns-sd is available.
 */
export async function probeMdnsCameraServices(
	timeoutMs = 1500,
): Promise<Array<{ serviceType: string; rawLine: string }>> {
	if (process.platform !== 'darwin') return [];
	const found: Array<{ serviceType: string; rawLine: string }> = [];

	for (const svc of ['_rtsp._tcp', '_onvif._tcp']) {
		await new Promise<void>((resolve) => {
			try {
				const proc = spawn('dns-sd', ['-B', svc, 'local.'], {
					shell: false,
				});
				let out = '';
				proc.stdout?.on('data', (d) => {
					out += d.toString('utf8');
				});
				const t = setTimeout(() => {
					try {
						proc.kill();
					} catch {
						// ignore
					}
					for (const line of out.split('\n')) {
						if (line.includes(' Add ')) {
							found.push({ serviceType: svc, rawLine: line.trim() });
						}
					}
					resolve();
				}, timeoutMs);
				proc.on('error', () => {
					clearTimeout(t);
					resolve();
				});
			} catch {
				resolve();
			}
		});
	}
	return found;
}
