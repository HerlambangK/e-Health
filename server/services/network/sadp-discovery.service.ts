import dgram from 'node:dgram';
import crypto from 'node:crypto';
import { normalizeMacAddress } from '~/server/utils/oui-vendor';

export interface SadpDiscoveryMatch {
	ipAddress: string;
	macAddress?: string;
	manufacturer: string;
	modelName?: string;
	firmwareVersion?: string;
	serialNumber?: string;
	commandPort: number;
	httpPort: number;
	isEzviz: boolean;
}

const SADP_MULTICAST = '239.255.255.250';
const SADP_PORT = 37020;

function extractTag(xml: string, tag: string): string {
	const m = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'i'));
	return m ? m[1].trim() : '';
}

/**
 * Probes Hikvision & EZVIZ cameras on LAN via official SADP UDP port 37020.
 * Many consumer/Wi-Fi cameras (such as EZVIZ CS-C1HC) do not support ONVIF 3702
 * but respond natively to SADP inquiry with exact model, MAC, firmware, and ports.
 */
export async function probeSadpDiscovery(options?: {
	targetIp?: string;
	timeoutMs?: number;
}): Promise<SadpDiscoveryMatch[]> {
	const timeoutMs = options?.timeoutMs ?? 2200;
	const targetHost = options?.targetIp || SADP_MULTICAST;
	const matches = new Map<string, SadpDiscoveryMatch>();

	const uuid = crypto.randomUUID().toUpperCase();
	const probeXml = `<?xml version="1.0" encoding="utf-8"?><Probe><Uuid>${uuid}</Uuid><Types>inquiry</Types></Probe>`;

	return new Promise((resolve) => {
		const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
		let closed = false;

		const finish = () => {
			if (!closed) {
				closed = true;
				try {
					socket.close();
				} catch {
					// ignore
				}
				resolve(Array.from(matches.values()));
			}
		};

		const timer = setTimeout(finish, timeoutMs);

		socket.on('error', () => {
			clearTimeout(timer);
			finish();
		});

		socket.on('message', (msg, rinfo) => {
			const xml = msg.toString('utf8');
			if (!xml.includes('<ProbeMatch>') && !xml.includes('<DeviceDescription>')) {
				return;
			}

			const ip = extractTag(xml, 'IPv4Address') || rinfo.address;
			const rawMac = extractTag(xml, 'MAC');
			const modelName = extractTag(xml, 'DeviceDescription') || undefined;
			const serialNumber = extractTag(xml, 'DeviceSN') || undefined;
			const firmwareVersion = extractTag(xml, 'SoftwareVersion') || undefined;
			const commandPort = Number(extractTag(xml, 'CommandPort')) || 8000;
			const httpPort = Number(extractTag(xml, 'HttpPort')) || 80;
			const isEzviz = extractTag(xml, 'EZVIZCode').toLowerCase() === 'true';

			matches.set(ip, {
				ipAddress: ip,
				macAddress: rawMac ? normalizeMacAddress(rawMac) : undefined,
				manufacturer: isEzviz ? 'EZVIZ (Hikvision)' : 'Hikvision',
				modelName,
				firmwareVersion,
				serialNumber,
				commandPort,
				httpPort,
				isEzviz,
			});
		});

		socket.bind(0, () => {
			try {
				if (!options?.targetIp) {
					socket.setBroadcast(true);
					socket.setMulticastTTL(2);
				}
				const payload = Buffer.from(probeXml, 'utf8');
				socket.send(payload, 0, payload.length, SADP_PORT, targetHost, (err) => {
					if (err) {
						clearTimeout(timer);
						finish();
					}
				});
			} catch {
				clearTimeout(timer);
				finish();
			}
		});
	});
}
