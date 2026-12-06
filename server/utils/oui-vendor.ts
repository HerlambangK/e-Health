export interface OuiInfo {
	vendor: string;
	category: 'cctv' | 'network' | 'iot' | 'server' | 'workstation' | 'unknown';
	likelyCamera: boolean;
}

// Curated OUI lookup table (uppercase XX:XX:XX prefix) covering CCTV cameras & clinic network hardware
const OUI_PREFIX_MAP: Record<string, OuiInfo> = {
	// Hikvision Digital Technology
	'00:12:12': { vendor: 'Hikvision', category: 'cctv', likelyCamera: true },
	'28:57:BE': { vendor: 'Hikvision', category: 'cctv', likelyCamera: true },
	'44:19:B6': { vendor: 'Hikvision', category: 'cctv', likelyCamera: true },
	'4C:BD:8F': { vendor: 'Hikvision', category: 'cctv', likelyCamera: true },
	'54:C4:15': { vendor: 'Hikvision', category: 'cctv', likelyCamera: true },
	'80:7C:62': { vendor: 'Hikvision', category: 'cctv', likelyCamera: true },
	'A4:14:37': { vendor: 'Hikvision', category: 'cctv', likelyCamera: true },
	'BC:AD:28': { vendor: 'Hikvision', category: 'cctv', likelyCamera: true },
	'C0:56:E3': { vendor: 'Hikvision', category: 'cctv', likelyCamera: true },
	'DC:07:F8': { vendor: 'Hikvision', category: 'cctv', likelyCamera: true },
	'EC:C8:9C': { vendor: 'Hikvision', category: 'cctv', likelyCamera: true },
	'B4:C9:B9': { vendor: 'EZVIZ / Hikvision', category: 'cctv', likelyCamera: true },

	// Dahua Technology
	'00:1B:C7': { vendor: 'Dahua Technology', category: 'cctv', likelyCamera: true },
	'14:A7:8B': { vendor: 'Dahua Technology', category: 'cctv', likelyCamera: true },
	'3C:EF:8C': { vendor: 'Dahua Technology', category: 'cctv', likelyCamera: true },
	'4C:11:BF': { vendor: 'Dahua Technology', category: 'cctv', likelyCamera: true },
	'90:02:A9': { vendor: 'Dahua Technology', category: 'cctv', likelyCamera: true },
	'A0:BD:1D': { vendor: 'Dahua Technology', category: 'cctv', likelyCamera: true },
	'BC:32:5F': { vendor: 'Dahua Technology', category: 'cctv', likelyCamera: true },
	'E0:50:8B': { vendor: 'Dahua Technology', category: 'cctv', likelyCamera: true },

	// Axis Communications
	'00:40:8C': { vendor: 'Axis Communications', category: 'cctv', likelyCamera: true },
	'AC:CC:8E': { vendor: 'Axis Communications', category: 'cctv', likelyCamera: true },
	'B8:A4:4F': { vendor: 'Axis Communications', category: 'cctv', likelyCamera: true },

	// Uniview
	'48:EA:63': { vendor: 'Uniview (UNV)', category: 'cctv', likelyCamera: true },
	'6C:F1:7E': { vendor: 'Uniview (UNV)', category: 'cctv', likelyCamera: true },

	// Reolink / Ezviz / Imou / Hanwha / Bosch / Vivotek / Foscam / Amcrest
	'EC:71:DB': { vendor: 'Reolink', category: 'cctv', likelyCamera: true },
	'00:0E:53': { vendor: 'Vivotek', category: 'cctv', likelyCamera: true },
	'00:02:D1': { vendor: 'Vivotek', category: 'cctv', likelyCamera: true },
	'00:09:18': { vendor: 'Hanwha Techwin (Samsung)', category: 'cctv', likelyCamera: true },
	'00:16:6C': { vendor: 'Hanwha Techwin (Samsung)', category: 'cctv', likelyCamera: true },
	'00:07:5F': { vendor: 'Bosch Security', category: 'cctv', likelyCamera: true },
	'00:0F:7C': { vendor: 'Foscam', category: 'cctv', likelyCamera: true },
	'C4:D6:55': { vendor: 'EZVIZ / Hikvision Consumer', category: 'cctv', likelyCamera: true },
	'9C:8E:CD': { vendor: 'Amcrest Technologies', category: 'cctv', likelyCamera: true },

	// TP-Link (routers + Tapo/Vigi cameras — NOT auto-classified as camera without RTSP/ONVIF evidence)
	'50:C7:BF': { vendor: 'TP-Link', category: 'network', likelyCamera: false },
	'B0:BE:76': { vendor: 'TP-Link', category: 'network', likelyCamera: false },
	'C0:06:C3': { vendor: 'TP-Link', category: 'network', likelyCamera: false },
	'98:DA:C4': { vendor: 'TP-Link', category: 'network', likelyCamera: false },
	'1C:61:B4': { vendor: 'TP-Link', category: 'network', likelyCamera: false },
	'B0:95:75': { vendor: 'TP-Link', category: 'network', likelyCamera: false },
	'E4:D3:32': { vendor: 'TP-Link', category: 'network', likelyCamera: false },
	'9C:6F:52': { vendor: 'ZTE Corporation', category: 'network', likelyCamera: false },

	// Ubiquiti & MikroTik & Cisco
	'04:18:D6': { vendor: 'Ubiquiti Networks', category: 'network', likelyCamera: false },
	'24:A4:3C': { vendor: 'Ubiquiti Networks', category: 'network', likelyCamera: false },
	'78:8A:20': { vendor: 'Ubiquiti Networks', category: 'network', likelyCamera: false },
	'F0:9F:C2': { vendor: 'Ubiquiti Networks', category: 'network', likelyCamera: false },
	'4C:5E:0C': { vendor: 'MikroTik', category: 'network', likelyCamera: false },
	'B8:69:F4': { vendor: 'MikroTik', category: 'network', likelyCamera: false },
	'CC:2D:E0': { vendor: 'MikroTik', category: 'network', likelyCamera: false },
	'D4:CA:6D': { vendor: 'MikroTik', category: 'network', likelyCamera: false },
	'00:1A:A1': { vendor: 'Cisco Systems', category: 'network', likelyCamera: false },
	'00:26:CB': { vendor: 'Cisco Systems', category: 'network', likelyCamera: false },

	// Espressif / Raspberry Pi (IoT)
	'24:0A:C4': { vendor: 'Espressif (ESP32/IoT)', category: 'iot', likelyCamera: false },
	'30:AE:A4': { vendor: 'Espressif (ESP32/IoT)', category: 'iot', likelyCamera: false },
	'7C:9E:BD': { vendor: 'Espressif (ESP32/IoT)', category: 'iot', likelyCamera: false },
	'A4:CF:12': { vendor: 'Espressif (ESP32/IoT)', category: 'iot', likelyCamera: false },
	'B8:27:EB': { vendor: 'Raspberry Pi Foundation', category: 'iot', likelyCamera: false },
	'DC:A6:32': { vendor: 'Raspberry Pi Foundation', category: 'iot', likelyCamera: false },
	'E4:5F:01': { vendor: 'Raspberry Pi Foundation', category: 'iot', likelyCamera: false },

	// Apple / Dell / HP / Intel / Synology
	'00:1C:B3': { vendor: 'Apple', category: 'workstation', likelyCamera: false },
	'3C:22:FB': { vendor: 'Apple', category: 'workstation', likelyCamera: false },
	'F0:18:98': { vendor: 'Apple', category: 'workstation', likelyCamera: false },
	'00:11:32': { vendor: 'Synology NAS', category: 'server', likelyCamera: false },
	'00:14:22': { vendor: 'Dell Inc.', category: 'workstation', likelyCamera: false },
	'00:50:56': { vendor: 'VMware Virtual NIC', category: 'server', likelyCamera: false },
};

export function normalizeMacAddress(mac?: string | null): string {
	if (!mac) return '';
	// Handle macOS arp -an omitting leading zeroes per octet (e.g. 9c:6f:52:e0:4:d4 -> 9C:6F:52:E0:04:D4)
	const separated = mac.trim().split(/[:\-]/);
	if (separated.length === 6 && separated.every((p) => /^[a-fA-F0-9]{1,2}$/.test(p))) {
		return separated.map((p) => p.padStart(2, '0').toUpperCase()).join(':');
	}
	const hex = mac.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
	if (hex.length !== 12) return mac.toUpperCase();
	return hex.match(/.{2}/g)!.join(':');
}

export function lookupOuiVendor(mac?: string | null): OuiInfo {
	const normalized = normalizeMacAddress(mac);
	if (!normalized || normalized.length < 8) {
		return { vendor: 'Unknown', category: 'unknown', likelyCamera: false };
	}
	const prefix = normalized.slice(0, 8);
	return (
		OUI_PREFIX_MAP[prefix] || {
			vendor: 'Unknown',
			category: 'unknown',
			likelyCamera: false,
		}
	);
}
