import type {
	IOpenService,
	ISecurityAssessment,
	ISecurityFinding,
} from '~/server/models/NetworkDevice';

const SEVERITY_RANK: Record<ISecurityAssessment['overallSeverity'], number> = {
	Critical: 5,
	High: 4,
	Medium: 3,
	Low: 2,
	Informational: 1,
};

/**
 * Performs non-destructive, configuration-level security assessment on discovered
 * network devices and registered CCTV cameras inside authorized LAN subnets.
 */
export function assessDeviceSecurity(input: {
	deviceType: string;
	ipAddress: string;
	openServices: IOpenService[];
	rtspSupported?: boolean;
	rtspRequiresAuth?: boolean;
	onvifSupported?: boolean;
	hasCredentialsConfigured?: boolean;
	firmwareVersion?: string;
	manufacturer?: string;
	protocol?: string;
}): ISecurityAssessment {
	const findings: ISecurityFinding[] = [];
	const openPorts = new Set((input.openServices || []).map((s) => s.port));

	// 1. Unauthenticated RTSP Stream Exposure
	if (input.rtspSupported && input.rtspRequiresAuth === false) {
		findings.push({
			code: 'UNAUTHENTICATED_RTSP_STREAM',
			title: 'Stream RTSP Terbuka Tanpa Autentikasi',
			severity: 'Critical',
			description: `Kamera ${input.ipAddress} mengizinkan RTSP DESCRIBE tanpa meminta username/password (200 OK). Siapa pun di segmen LAN ini dapat melihat feed video.`,
			remediation:
				'Aktifkan RTSP Digest/Basic Authentication pada panel admin kamera dan simpan kredensial resmi di Credential Vault.',
		});
	}

	// 2. Legacy Insecure Management / Remote Access Protocols (Telnet 23, FTP 21)
	if (openPorts.has(23) || openPorts.has(21)) {
		const exposed = [openPorts.has(23) ? 'Telnet (23)' : '', openPorts.has(21) ? 'FTP (21)' : '']
			.filter(Boolean)
			.join(', ');
		findings.push({
			code: 'INSECURE_LEGACY_SERVICES',
			title: `Protokol Cleartext Legacy Terbuka (${exposed})`,
			severity: 'High',
			description: `Perangkat ${input.ipAddress} membuka layanan tidak terenkripsi (${exposed}) yang rentan terhadap penyadapan kredensial di jaringan lokal.`,
			remediation:
				'Nonaktifkan layanan Telnet/FTP pada konfigurasi firmware perangkat dan isolasi ke VLAN manajemen terpisah.',
		});
	}

	// 3. Unencrypted Management UI / Stream Transport
	if (openPorts.has(80) && !openPorts.has(443)) {
		findings.push({
			code: 'CLEARTEXT_HTTP_MANAGEMENT',
			title: 'Antarmuka Web HTTP Tanpa HTTPS (Port 80 Only)',
			severity: 'Medium',
			description: `Perangkat ${input.ipAddress} hanya membuka HTTP (80) tanpa HTTPS (443) untuk panel konfigurasi.`,
			remediation:
				'Aktifkan HTTPS/TLS pada perangkat atau batasi akses port 80 hanya dari VLAN manajemen Admin.',
		});
	}

	if (input.rtspSupported && input.protocol !== 'hls') {
		findings.push({
			code: 'CLEARTEXT_RTSP_LAN',
			title: 'Transpor RTSP Tidak Terenkripsi di LAN (Port 554)',
			severity: 'Low',
			description: `Stream video dari ${input.ipAddress} ditransmisikan via RTSP cleartext ke MediaMTX gateway sebelum dienkapsulasi ke WebRTC/HTTPS.`,
			remediation:
				'Tempatkan kamera CCTV pada VLAN terisolasi khusus CCTV dan aktifkan RTSPS jika didukung firmware.',
		});
	}

	// 4. Registered Camera Missing Authorized Credentials
	if (
		input.deviceType === 'cctv' &&
		input.hasCredentialsConfigured === false &&
		input.rtspRequiresAuth !== false
	) {
		findings.push({
			code: 'MISSING_AUTHORIZED_CREDENTIALS',
			title: 'Kredensial Resmi Kamera Belum Disimpan di Vault',
			severity: 'Medium',
			description: `Perangkat CCTV ${input.ipAddress} memerlukan autentikasi resmi, namun profil kredensial belum tersedia di Vault atau detail kamera.`,
			remediation:
				'Tambahkan kredensial resmi kamera melalui tab Credential Vault atau halaman Detail Kamera.',
		});
	}

	// 5. Proprietary SDK Only / RTSP & ONVIF Disabled
	if (
		input.deviceType === 'cctv' &&
		!input.rtspSupported &&
		!input.onvifSupported &&
		openPorts.has(8000)
	) {
		findings.push({
			code: 'PROPRIETARY_SDK_ONLY',
			title: 'Hanya SDK Proprietary Terbuka (RTSP/ONVIF Nonaktif)',
			severity: 'Informational',
			description: `${input.manufacturer || 'Kamera'} di ${input.ipAddress} hanya membuka port SDK 8000 sementara RTSP (554) dan ONVIF (3702) tidak aktif.`,
			remediation:
				'Aktifkan RTSP/LAN Live View pada perangkat lunak vendor atau gunakan model IP Camera dengan standar ONVIF Profile S & RTSP.',
		});
	}

	// 6. Firmware Inventory Visibility
	if (input.firmwareVersion) {
		findings.push({
			code: 'FIRMWARE_VERSION_COLLECTED',
			title: `Versi Firmware Teridentifikasi: ${input.firmwareVersion}`,
			severity: 'Informational',
			description: `Firmware ${input.firmwareVersion} dilaporkan oleh protokol discovery pada ${input.ipAddress}.`,
			remediation:
				'Verifikasi secara berkala apakah vendor merilis pembaruan keamanan terbaru untuk build firmware tersebut.',
		});
	}

	let overallSeverity: ISecurityAssessment['overallSeverity'] = 'Informational';
	for (const f of findings) {
		if (SEVERITY_RANK[f.severity] > SEVERITY_RANK[overallSeverity]) {
			overallSeverity = f.severity;
		}
	}

	return {
		overallSeverity,
		findings,
		assessedAt: new Date(),
	};
}
