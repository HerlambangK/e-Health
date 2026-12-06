import { describe, it, expect } from 'vitest';
import {
	canAccessRoute,
	hasPermission,
} from '../utils/permissions';
import { accountNavigationLinks } from '../utils';
import {
	decryptSecret,
	encryptSecret,
	isIpInCidr,
	isPrivateLanIp,
	maskStreamUrl,
	parseSafeLanCidr,
	redactSensitiveFields,
	validateCameraStreamUrl,
} from '../server/utils/network-security';
import { lookupOuiVendor, normalizeMacAddress } from '../server/utils/oui-vendor';
import { classifyNetworkDevice } from '../server/services/network/cctv-detection.service';
import {
	groupOnvifProfilesByChannel,
	parseHikvisionIsapiChannels,
} from '../server/utils/nvr-parsers';
import { assessDeviceSecurity } from '../server/services/network/security-assessment.service';
import {
	paginateWallCameras,
	resolveAdaptiveGridCount,
	resolveGridLayoutClasses,
} from '../utils/cctv-layout';

describe('Network & CCTV Monitoring RBAC and Navigation', () => {
	it('allows admin full CRUD on network and cctv resources', () => {
		expect(hasPermission('admin', 'network', 'create')).toBe(true);
		expect(hasPermission('admin', 'network', 'read')).toBe(true);
		expect(hasPermission('admin', 'network', 'delete')).toBe(true);
		expect(hasPermission('admin', 'cctv', 'create')).toBe(true);
		expect(hasPermission('admin', 'cctv', 'read')).toBe(true);
		expect(hasPermission('admin', 'cctv', 'update')).toBe(true);
		expect(hasPermission('admin', 'cctv', 'delete')).toBe(true);
	});

	it('restricts clinical staff to read-only and denies patient/billing', () => {
		expect(hasPermission('doctor', 'cctv', 'read')).toBe(true);
		expect(hasPermission('doctor', 'cctv', 'update')).toBe(false);
		expect(hasPermission('nurse', 'network', 'create')).toBe(false);
		expect(hasPermission('patient', 'cctv', 'read')).toBe(false);
		expect(hasPermission('billing', 'network', 'read')).toBe(false);
		expect(canAccessRoute('admin', '/network-cctv/monitoring')).toBe(true);
		expect(canAccessRoute('patient', '/network-cctv')).toBe(false);
	});

	it('registers Network & CCTV menu link in accountNavigationLinks', () => {
		const nav = accountNavigationLinks.find((l) => l.href === '/network-cctv');
		expect(nav).toBeDefined();
		expect(nav?.name).toBe('Network & CCTV');
	});
});

describe('Network Security, AES-256-GCM & SSRF Protections', () => {
	it('encrypts and decrypts camera credentials without leaving plaintext', () => {
		const encrypted = encryptSecret('SuperSecretCamPass#2026');
		expect(encrypted.ciphertext).toBeTruthy();
		expect(encrypted.ciphertext).not.toContain('SuperSecretCamPass');
		expect(decryptSecret(encrypted)).toBe('SuperSecretCamPass#2026');
	});

	it('masks embedded credentials in RTSP URLs and redacts audit payloads', () => {
		const masked = maskStreamUrl('rtsp://admin:pass123@192.168.1.50:554/Streaming/Channels/101');
		expect(masked).toBe('rtsp://192.168.1.50:554/Streaming/Channels/101');
		expect(masked).not.toContain('admin');
		expect(masked).not.toContain('pass123');

		const redacted = redactSensitiveFields({
			ip: '192.168.1.50',
			password: 'secret',
			rtspUrl: 'rtsp://root:toor@192.168.1.50:554/live',
		});
		expect(redacted.password).toBe('[REDACTED]');
		expect(redacted.rtspUrl).toBe('rtsp://192.168.1.50:554/live');
	});

	it('accepts safe RFC1918 subnets and blocks external or oversized CIDRs', () => {
		const parsed = parseSafeLanCidr('192.168.1.0/24');
		expect(parsed.hostCount).toBe(254);
		expect(isIpInCidr('192.168.1.50', '192.168.1.0/24')).toBe(true);
		expect(isIpInCidr('192.168.2.50', '192.168.1.0/24')).toBe(false);

		expect(() => parseSafeLanCidr('8.8.8.0/24')).toThrow();
		expect(() => parseSafeLanCidr('192.168.0.0/16')).toThrow();
		expect(isPrivateLanIp('169.254.169.254')).toBe(false);
		expect(isPrivateLanIp('10.10.20.5')).toBe(true);
	});

	it('blocks SSRF and command injection in camera stream URLs', () => {
		expect(
			validateCameraStreamUrl('rtsp://192.168.1.60:554/stream1', '192.168.1.60').valid,
		).toBe(true);
		expect(
			validateCameraStreamUrl('rtsp://169.254.169.254:554/latest').valid,
		).toBe(false);
		expect(
			validateCameraStreamUrl('rtsp://192.168.1.60:554/stream1;rm -rf /').valid,
		).toBe(false);
		expect(
			validateCameraStreamUrl('file:///etc/passwd').valid,
		).toBe(false);
	});
});

describe('OUI Lookup & Multi-Indicator CCTV Classification', () => {
	it('normalizes MAC addresses including macOS zero-trimmed octets and identifies known CCTV vendors', () => {
		expect(normalizeMacAddress('28-57-be-11-22-33')).toBe('28:57:BE:11:22:33');
		expect(normalizeMacAddress('9c:6f:52:e0:4:d4')).toBe('9C:6F:52:E0:04:D4');
		expect(normalizeMacAddress('b4-c9-b9-a6-ad-b7')).toBe('B4:C9:B9:A6:AD:B7');
		const oui = lookupOuiVendor('28:57:BE:11:22:33');
		expect(oui.vendor).toBe('Hikvision');
		expect(oui.likelyCamera).toBe(true);
		const ezvizOui = lookupOuiVendor('b4:c9:b9:a6:ad:b7');
		expect(ezvizOui.vendor).toBe('EZVIZ / Hikvision');
		expect(ezvizOui.likelyCamera).toBe(true);
	});

	it('does NOT classify a host as CCTV solely because port 554 TCP is open', () => {
		const singlePortResult = classifyNetworkDevice({
			openServices: [{ port: 554, protocol: 'tcp', service: 'rtsp' }],
			ouiInfo: { vendor: 'Unknown', category: 'unknown', likelyCamera: false },
		});
		expect(singlePortResult.deviceType).not.toBe('cctv');
		expect(singlePortResult.cctvScore).toBeLessThan(45);
	});

	it('identifies Hikvision NVR/DVR recorders by model family (regression: trailing \\b never matched digits)', () => {
		const hik = {
			vendor: 'Hikvision',
			category: 'cctv' as const,
			likelyCamera: true,
		};
		const services = [
			{ port: 554, protocol: 'tcp' as const, service: 'rtsp' },
			{ port: 8000, protocol: 'tcp' as const, service: 'hikvision-sdk' },
			{ port: 80, protocol: 'tcp' as const, service: 'http' },
		];
		// modelName reaches the role classifier through the SADP/ONVIF match.
		const roleOf = (modelName: string) =>
			classifyNetworkDevice({
				openServices: services,
				ouiInfo: hik,
				sadpMatch: {
					ipAddress: '172.16.1.203',
					manufacturer: 'Hikvision',
					modelName,
					commandPort: 8000,
					httpPort: 80,
					isEzviz: false,
				},
			}).deviceRole;

		// The two NVRs present on this network, plus other recorder families.
		for (const modelName of [
			'DS-7732NXI-K4(D)',
			'DS-7632NXI-K2(E)',
			'DS-96128NI',
			'DS-8616NXI',
		]) {
			expect(roleOf(modelName)).toBe('nvr');
		}

		// DVR families must not be reported as cameras either.
		for (const modelName of ['DS-7208HQHI', 'DS-7316HUHI']) {
			expect(roleOf(modelName)).toBe('dvr');
		}

		// Real IP cameras must stay cameras — the NVR patterns must not over-match.
		for (const modelName of [
			'DS-2CD1121G0-I',
			'DS-2CD1043G2-LIU',
			'DS-2CD2143G2-IS',
			'EZVIZ CS-C1HC',
		]) {
			expect(roleOf(modelName)).toBe('camera');
		}
	});

	it('classifies a device as CCTV when multiple corroborating indicators exist', () => {
		const confirmedCamera = classifyNetworkDevice({
			openServices: [
				{ port: 554, protocol: 'tcp', service: 'rtsp' },
				{ port: 8000, protocol: 'tcp', service: 'hikvision-sdk' },
			],
			ouiInfo: lookupOuiVendor('28:57:BE:AA:BB:CC'),
			rtspProbe: { supported: true, requiresAuth: true, serverHeader: 'Hikvision' },
		});
		expect(confirmedCamera.deviceType).toBe('cctv');
		expect(confirmedCamera.cctvScore).toBeGreaterThanOrEqual(45);
		expect(confirmedCamera.rtspSupported).toBe(true);
	});

	it('classifies EZVIZ/Hikvision SADP responder with port 8000 as CCTV', () => {
		const sadpResult = classifyNetworkDevice({
			openServices: [{ port: 8000, protocol: 'tcp', service: 'hikvision-sdk' }],
			ouiInfo: lookupOuiVendor('b4:c9:b9:a6:ad:b7'),
			sadpMatch: {
				ipAddress: '192.168.1.2',
				macAddress: 'B4:C9:B9:A6:AD:B7',
				manufacturer: 'EZVIZ (Hikvision)',
				modelName: 'CS-C1HC-D0-1D2WFR',
				firmwareVersion: 'V5.3.2build 230628',
				commandPort: 8000,
				httpPort: 80,
				isEzviz: true,
			},
		});
		expect(sadpResult.deviceType).toBe('cctv');
		expect(sadpResult.modelName).toBe('CS-C1HC-D0-1D2WFR');
		expect(sadpResult.firmwareVersion).toBe('V5.3.2build 230628');
		expect(sadpResult.cctvScore).toBe(100);
		expect(sadpResult.confidenceLevel).toBe('Confirmed Camera');
	});

	it('assigns accurate confidence levels across Confirmed, Probable, Possible, and Unknown devices', () => {
		const probable = classifyNetworkDevice({
			openServices: [{ port: 37777, protocol: 'tcp', service: 'dahua-sdk' }],
			ouiInfo: lookupOuiVendor('3C:EF:8C:11:22:33'), // Dahua OUI
		});
		expect(probable.deviceType).toBe('cctv');
		expect(probable.confidenceLevel).toBe('Probable Camera');

		const possible = classifyNetworkDevice({
			openServices: [{ port: 554, protocol: 'tcp', service: 'rtsp' }],
			ouiInfo: { vendor: 'Unknown', category: 'unknown', likelyCamera: false },
		});
		expect(possible.confidenceLevel).toBe('Possible Camera');

		const unknown = classifyNetworkDevice({
			openServices: [{ port: 22, protocol: 'tcp', service: 'ssh' }],
			ouiInfo: { vendor: 'Unknown', category: 'unknown', likelyCamera: false },
		});
		expect(unknown.deviceType).toBe('server');
		expect(unknown.confidenceLevel).toBe('Unknown Device');
	});
});

describe('Non-Destructive CCTV Security Configuration Assessment', () => {
	it('flags unauthenticated RTSP as Critical', () => {
		const result = assessDeviceSecurity({
			deviceType: 'cctv',
			ipAddress: '192.168.1.50',
			openServices: [{ port: 554, protocol: 'tcp', service: 'rtsp' }],
			rtspSupported: true,
			rtspRequiresAuth: false,
		});
		expect(result.overallSeverity).toBe('Critical');
		expect(result.findings.some((f) => f.code === 'UNAUTHENTICATED_RTSP_STREAM')).toBe(true);
	});

	it('flags Telnet/FTP exposure as High and HTTP-only or missing Vault creds as Medium', () => {
		const telnetRes = assessDeviceSecurity({
			deviceType: 'cctv',
			ipAddress: '192.168.1.51',
			openServices: [{ port: 23, protocol: 'tcp', service: 'telnet' }],
		});
		expect(telnetRes.overallSeverity).toBe('High');
		expect(telnetRes.findings.some((f) => f.code === 'INSECURE_LEGACY_SERVICES')).toBe(true);

		const missingCredsRes = assessDeviceSecurity({
			deviceType: 'cctv',
			ipAddress: '192.168.1.52',
			openServices: [{ port: 80, protocol: 'tcp', service: 'http' }],
			rtspSupported: true,
			rtspRequiresAuth: true,
			hasCredentialsConfigured: false,
		});
		expect(missingCredsRes.overallSeverity).toBe('Medium');
		expect(missingCredsRes.findings.some((f) => f.code === 'CLEARTEXT_HTTP_MANAGEMENT')).toBe(true);
		expect(missingCredsRes.findings.some((f) => f.code === 'MISSING_AUTHORIZED_CREDENTIALS')).toBe(true);
	});

	it('records Informational findings for proprietary SDK-only devices with firmware metadata', () => {
		const sdkRes = assessDeviceSecurity({
			deviceType: 'cctv',
			ipAddress: '192.168.1.2',
			manufacturer: 'EZVIZ (Hikvision)',
			firmwareVersion: 'V5.3.2build 230628',
			openServices: [{ port: 8000, protocol: 'tcp', service: 'hikvision-sdk' }],
			rtspSupported: false,
			onvifSupported: false,
		});
		expect(sdkRes.overallSeverity).toBe('Informational');
		expect(sdkRes.findings.some((f) => f.code === 'PROPRIETARY_SDK_ONLY')).toBe(true);
		expect(sdkRes.findings.some((f) => f.code === 'FIRMWARE_VERSION_COLLECTED')).toBe(true);
	});
});

describe('Auto-Adaptive CCTV Wall Grid & Pagination', () => {
	it('calculates responsive grid capacities (1, 2, 4, 9, 16) automatically', () => {
		expect(resolveAdaptiveGridCount('auto', 0)).toBe(1);
		expect(resolveAdaptiveGridCount('auto', 1)).toBe(1);
		expect(resolveAdaptiveGridCount('auto', 2)).toBe(2);
		expect(resolveAdaptiveGridCount('auto', 3)).toBe(4);
		expect(resolveAdaptiveGridCount('auto', 4)).toBe(4);
		expect(resolveAdaptiveGridCount('auto', 5)).toBe(9);
		expect(resolveAdaptiveGridCount('auto', 9)).toBe(9);
		expect(resolveAdaptiveGridCount('auto', 10)).toBe(16);
		expect(resolveAdaptiveGridCount('auto', 25)).toBe(16);
		expect(resolveAdaptiveGridCount(4, 20)).toBe(4);
		expect(resolveGridLayoutClasses(9)).toContain('xl:grid-cols-3');
	});

	it('paginates walls with more than 16 cameras cleanly', () => {
		const items = Array.from({ length: 25 }, (_, i) => `cam-${i + 1}`);
		const page1 = paginateWallCameras(items, 1, 16);
		const page2 = paginateWallCameras(items, 2, 16);
		const overflowPage = paginateWallCameras(items, 99, 16);
		expect(page1).toHaveLength(16);
		expect(page1[0]).toBe('cam-1');
		expect(page2).toHaveLength(9);
		expect(page2[0]).toBe('cam-17');
		expect(overflowPage).toHaveLength(9);
	});
});

describe('NVR/DVR Classification & Multi-Channel Enumeration', () => {
	it('classifies NVR and DVR video recorders with deviceRole metadata', () => {
		const nvr = classifyNetworkDevice({
			openServices: [
				{ port: 554, protocol: 'tcp', service: 'rtsp' },
				{ port: 8000, protocol: 'tcp', service: 'hikvision-sdk' },
			],
			ouiInfo: lookupOuiVendor('28:57:BE:11:22:33'),
			rtspProbe: { supported: true, requiresAuth: true, serverHeader: 'Hikvision' },
			httpBanner: { serverHeader: 'DNVRS-Webs', title: 'DS-7608NI-K2 NVR' },
		});
		expect(nvr.deviceType).toBe('cctv');
		expect(nvr.deviceRole).toBe('nvr');
		expect(nvr.confidenceLevel).toBe('Confirmed Camera');

		const dvr = classifyNetworkDevice({
			openServices: [{ port: 37777, protocol: 'tcp', service: 'dahua-sdk' }],
			ouiInfo: lookupOuiVendor('3C:EF:8C:AA:BB:CC'),
			hostname: 'DVR-Lobby-XVR5104',
		});
		expect(dvr.deviceType).toBe('cctv');
		expect(dvr.deviceRole).toBe('dvr');
	});

	it('parses Hikvision ISAPI XML channel definitions into Main and Sub streams', () => {
		const sampleXml = `
			<StreamingChannelList>
				<StreamingChannel><id>101</id><channelName>Lobby</channelName><videoCodecType>H.264</videoCodecType><videoResolutionWidth>1920</videoResolutionWidth><videoResolutionHeight>1080</videoResolutionHeight></StreamingChannel>
				<StreamingChannel><id>102</id><channelName>Lobby</channelName><videoCodecType>H.264</videoCodecType><videoResolutionWidth>640</videoResolutionWidth><videoResolutionHeight>480</videoResolutionHeight></StreamingChannel>
				<StreamingChannel><id>201</id><channelName>IGD Entrance</channelName><videoCodecType>H.265</videoCodecType><videoResolutionWidth>2560</videoResolutionWidth><videoResolutionHeight>1440</videoResolutionHeight></StreamingChannel>
			</StreamingChannelList>
		`;
		const channels = parseHikvisionIsapiChannels(sampleXml);
		expect(channels).toHaveLength(2);
		expect(channels[0].channelNumber).toBe(1);
		expect(channels[0].channelName).toBe('Lobby');
		expect(channels[0].mainStreamPath).toBe('/Streaming/Channels/101');
		expect(channels[0].subStreamPath).toBe('/Streaming/Channels/102');
		expect(channels[0].resolution).toBe('1920x1080');
		expect(channels[1].channelNumber).toBe(2);
		expect(channels[1].codec).toBe('H.265');
	});

	it('groups ONVIF profiles across multiple NVR channels cleanly', () => {
		const channels = groupOnvifProfilesByChannel([
			{ name: 'Ch1 Main', token: 'p101', encoding: 'H264', resolution: '1920x1080', rtspUrl: 'rtsp://192.168.1.50:554/Streaming/Channels/101' },
			{ name: 'Ch1 Sub', token: 'p102', encoding: 'H264', resolution: '640x480', rtspUrl: 'rtsp://192.168.1.50:554/Streaming/Channels/102' },
			{ name: 'Ch2 Main', token: 'p201', encoding: 'H264', resolution: '1920x1080', rtspUrl: 'rtsp://192.168.1.50:554/Streaming/Channels/201' },
		]);
		expect(channels).toHaveLength(2);
		expect(channels[0].mainStreamPath).toBe('/Streaming/Channels/101');
		expect(channels[0].subStreamPath).toBe('/Streaming/Channels/102');
		expect(channels[1].channelNumber).toBe(2);
		expect(channels[1].mainStreamPath).toBe('/Streaming/Channels/201');
	});
});
