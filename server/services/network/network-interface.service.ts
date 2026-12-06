import os from 'node:os';
import NetworkInterface from '~/server/models/NetworkInterface';
import {
	intToIp,
	ipToInt,
	isPrivateLanIp,
	parseSafeLanCidr,
} from '~/server/utils/network-security';

export interface DetectedOsInterface {
	name: string;
	ipAddress: string;
	netmask: string;
	subnet: string;
	macAddress: string;
	isPrivate: boolean;
}

function netmaskToPrefix(netmask: string): number {
	const parts = netmask.split('.').map(Number);
	if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return 24;
	const maskInt =
		((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
	let bits = 0;
	for (let i = 31; i >= 0; i--) {
		if ((maskInt & (1 << i)) !== 0) bits++;
		else break;
	}
	return bits;
}

export function detectHostNetworkInterfaces(): DetectedOsInterface[] {
	const ifaces = os.networkInterfaces();
	const results: DetectedOsInterface[] = [];

	for (const [name, entries] of Object.entries(ifaces)) {
		if (!entries) continue;
		for (const entry of entries) {
			if (entry.family !== 'IPv4' || entry.internal) continue;
			if (!entry.address || !entry.netmask) continue;

			const prefix = Math.max(22, Math.min(32, netmaskToPrefix(entry.netmask)));
			const ipInt = ipToInt(entry.address);
			const maskInt = (~0 << (32 - prefix)) >>> 0;
			const networkIp = intToIp((ipInt & maskInt) >>> 0);
			const subnet = `${networkIp}/${prefix}`;

			results.push({
				name,
				ipAddress: entry.address,
				netmask: entry.netmask,
				subnet,
				macAddress: (entry.mac || '').toUpperCase(),
				isPrivate: isPrivateLanIp(entry.address),
			});
		}
	}

	return results;
}

export async function syncHostInterfacesToDb() {
	const detected = detectHostNetworkInterfaces().filter((i) => i.isPrivate);
	for (const item of detected) {
		await NetworkInterface.findOneAndUpdate(
			{ subnet: item.subnet },
			{
				$setOnInsert: {
					name: `${item.name} (${item.subnet})`,
					ipAddress: item.ipAddress,
					subnet: item.subnet,
					macAddress: item.macAddress,
					status: 'active',
					isApproved: false, // Must be explicitly approved by admin!
					isSystemDetected: true,
					description: `Interface lokal terdeteksi otomatis pada host (${item.name})`,
				},
			},
			{ upsert: true },
		);
	}
	return detected;
}

export async function assertSubnetApprovedForScan(rawSubnet: string) {
	const parsed = parseSafeLanCidr(rawSubnet);
	const iface = await NetworkInterface.findOne({
		subnet: parsed.cidr,
		status: 'active',
		isApproved: true,
	}).lean();

	if (!iface) {
		throw new Error(
			`Subnet ${parsed.cidr} belum terdaftar atau belum disetujui (isApproved) oleh Admin di daftar Network Interfaces.`,
		);
	}

	return { parsed, iface };
}
