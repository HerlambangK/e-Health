import dgram from 'node:dgram';
import crypto from 'node:crypto';
import net from 'node:net';

export interface OnvifDiscoveryMatch {
	ipAddress: string;
	xAddrs: string[];
	onvifEndpoint: string;
	scopes: string[];
	manufacturer?: string;
	modelName?: string;
	deviceName?: string;
	types: string[];
}

export interface OnvifStreamInfo {
	manufacturer?: string;
	modelName?: string;
	firmwareVersion?: string;
	serialNumber?: string;
	profiles: Array<{
		name: string;
		token: string;
		encoding?: string;
		resolution?: string;
		rtspUrl?: string;
	}>;
}

const WS_DISCOVERY_MULTICAST = '239.255.255.250';
const WS_DISCOVERY_PORT = 3702;

function buildWsDiscoveryProbeXml(): string {
	const messageId = `uuid:${crypto.randomUUID()}`;
	return `<?xml version="1.0" encoding="UTF-8"?>
<e:Envelope xmlns:e="http://www.w3.org/2003/05/soap-envelope"
  xmlns:w="http://schemas.xmlsoap.org/ws/2004/08/addressing"
  xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery"
  xmlns:dn="http://www.onvif.org/ver10/network/wsdl">
  <e:Header>
    <w:MessageID>${messageId}</w:MessageID>
    <w:To e:mustUnderstand="true">urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To>
    <w:Action a:mustUnderstand="true" xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing">http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action>
  </e:Header>
  <e:Body>
    <d:Probe>
      <d:Types>dn:NetworkVideoTransmitter</d:Types>
    </d:Probe>
  </e:Body>
</e:Envelope>`;
}

function extractXmlTag(xml: string, tagName: string): string {
	const regex = new RegExp(
		`<(?:[a-zA-Z0-9_-]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${tagName}>`,
		'i',
	);
	const m = xml.match(regex);
	return m ? m[1].trim() : '';
}

function extractAllXmlTags(xml: string, tagName: string): string[] {
	const regex = new RegExp(
		`<(?:[a-zA-Z0-9_-]+:)?${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?${tagName}>`,
		'gi',
	);
	const out: string[] = [];
	let match: RegExpExecArray | null;
	while ((match = regex.exec(xml)) !== null) {
		out.push(match[1].trim());
	}
	return out;
}

function parseScopesMetadata(scopes: string[]): {
	manufacturer?: string;
	modelName?: string;
	deviceName?: string;
} {
	let manufacturer: string | undefined;
	let modelName: string | undefined;
	let deviceName: string | undefined;

	for (const scope of scopes) {
		const decoded = decodeURIComponent(scope);
		if (decoded.includes('/hardware/')) {
			modelName = decoded.split('/hardware/').pop()?.trim();
		} else if (decoded.includes('/name/')) {
			deviceName = decoded.split('/name/').pop()?.trim();
		} else if (decoded.includes('/manufacturer/')) {
			manufacturer = decoded.split('/manufacturer/').pop()?.trim();
		}
	}

	if (!manufacturer && (modelName || deviceName)) {
		const combined = `${modelName || ''} ${deviceName || ''}`.toLowerCase();
		if (combined.includes('hik') || combined.startsWith('ds-')) manufacturer = 'Hikvision';
		else if (combined.includes('dahua') || combined.startsWith('ipc-')) manufacturer = 'Dahua Technology';
		else if (combined.includes('axis')) manufacturer = 'Axis Communications';
		else if (combined.includes('reolink')) manufacturer = 'Reolink';
		else if (combined.includes('tapo') || combined.includes('tp-link')) manufacturer = 'TP-Link';
		else if (combined.includes('uniview') || combined.includes('unv')) manufacturer = 'Uniview';
	}

	return { manufacturer, modelName, deviceName };
}

/**
 * Performs real ONVIF WS-Discovery via UDP port 3702.
 * Supports multicast discovery on LAN or targeted unicast probe to a specific IP.
 */
export async function probeOnvifWsDiscovery(options?: {
	targetIp?: string;
	timeoutMs?: number;
}): Promise<OnvifDiscoveryMatch[]> {
	const timeoutMs = options?.timeoutMs ?? 2200;
	const targetHost = options?.targetIp || WS_DISCOVERY_MULTICAST;
	const matches = new Map<string, OnvifDiscoveryMatch>();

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
			if (!xml.includes('ProbeMatch') && !xml.includes('XAddrs')) return;

			const xAddrsRaw = extractXmlTag(xml, 'XAddrs');
			const scopesRaw = extractXmlTag(xml, 'Scopes');
			const typesRaw = extractXmlTag(xml, 'Types');

			const xAddrs = xAddrsRaw.split(/\s+/).filter(Boolean);
			const scopes = scopesRaw.split(/\s+/).filter(Boolean);
			const types = typesRaw.split(/\s+/).filter(Boolean);

			const preferredUrl =
				xAddrs.find((u) => net.isIPv4(new URL(u).hostname)) || xAddrs[0] || '';
			const meta = parseScopesMetadata(scopes);

			matches.set(rinfo.address, {
				ipAddress: rinfo.address,
				xAddrs,
				onvifEndpoint: preferredUrl,
				scopes,
				types,
				...meta,
			});
		});

		socket.bind(0, () => {
			try {
				if (!options?.targetIp) {
					socket.setBroadcast(true);
					socket.setMulticastTTL(2);
				}
				const payload = Buffer.from(buildWsDiscoveryProbeXml(), 'utf8');
				socket.send(payload, 0, payload.length, WS_DISCOVERY_PORT, targetHost, (err) => {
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

function buildWsSecurityHeader(username?: string, password?: string): string {
	if (!username) return '';
	const nonceBytes = crypto.randomBytes(16);
	const created = new Date().toISOString();
	const digest = crypto
		.createHash('sha1')
		.update(
			Buffer.concat([
				nonceBytes,
				Buffer.from(created, 'utf8'),
				Buffer.from(password || '', 'utf8'),
			]),
		)
		.digest('base64');

	return `<s:Header>
    <Security s:mustUnderstand="1" xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">
      <UsernameToken>
        <Username>${escapeXml(username)}</Username>
        <Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest">${digest}</Password>
        <Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">${nonceBytes.toString('base64')}</Nonce>
        <Created xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">${created}</Created>
      </UsernameToken>
    </Security>
  </s:Header>`;
}

function escapeXml(str: string): string {
	return str
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

async function callOnvifSoap(
	endpoint: string,
	actionBody: string,
	username?: string,
	password?: string,
	timeoutMs = 3500,
): Promise<string> {
	const header = buildWsSecurityHeader(username, password);
	const envelope = `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope">
  ${header}
  <s:Body>${actionBody}</s:Body>
</s:Envelope>`;

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const res = await fetch(endpoint, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/soap+xml; charset=utf-8',
			},
			body: envelope,
			signal: controller.signal,
		});
		const text = await res.text();
		if (!res.ok) {
			throw new Error(`ONVIF HTTP ${res.status}`);
		}
		return text;
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Fetches official ONVIF device metadata & streaming profiles when endpoint + credentials are provided.
 */
export async function fetchOnvifDeviceDetails(
	onvifEndpoint: string,
	username?: string,
	password?: string,
): Promise<OnvifStreamInfo> {
	const info: OnvifStreamInfo = { profiles: [] };

	// 1. GetDeviceInformation
	try {
		const devXml = await callOnvifSoap(
			onvifEndpoint,
			`<GetDeviceInformation xmlns="http://www.onvif.org/ver10/device/wsdl"/>`,
			username,
			password,
		);
		info.manufacturer = extractXmlTag(devXml, 'Manufacturer') || undefined;
		info.modelName = extractXmlTag(devXml, 'Model') || undefined;
		info.firmwareVersion = extractXmlTag(devXml, 'FirmwareVersion') || undefined;
		info.serialNumber = extractXmlTag(devXml, 'SerialNumber') || undefined;
	} catch {
		// Some cameras restrict GetDeviceInformation until auth or use media service URL
	}

	// 2. GetCapabilities to find Media Service XAddr
	let mediaUrl = onvifEndpoint.replace('/device_service', '/media_service');
	try {
		const capXml = await callOnvifSoap(
			onvifEndpoint,
			`<GetCapabilities xmlns="http://www.onvif.org/ver10/device/wsdl"><Category>Media</Category></GetCapabilities>`,
			username,
			password,
		);
		const mediaBlock = extractXmlTag(capXml, 'Media');
		const xaddr = extractXmlTag(mediaBlock, 'XAddr');
		if (xaddr) mediaUrl = xaddr;
	} catch {
		// fallback to standard media_service path
	}

	// 3. GetProfiles
	try {
		const profXml = await callOnvifSoap(
			mediaUrl,
			`<GetProfiles xmlns="http://www.onvif.org/ver10/media/wsdl"/>`,
			username,
			password,
		);
		const profileBlocks = extractAllXmlTags(profXml, 'Profiles');
		const rawTokens = [...profXml.matchAll(/<[^:>]*:?Profiles[^>]+token="([^"]+)"/gi)];

		for (let i = 0; i < profileBlocks.length; i++) {
			const block = profileBlocks[i];
			const token = rawTokens[i]?.[1] || `Profile_${i + 1}`;
			const name = extractXmlTag(block, 'Name') || token;
			const encoding = extractXmlTag(block, 'Encoding') || undefined;
			const width = extractXmlTag(block, 'Width');
			const height = extractXmlTag(block, 'Height');
			const resolution = width && height ? `${width}x${height}` : undefined;

			let rtspUrl: string | undefined;
			try {
				const uriXml = await callOnvifSoap(
					mediaUrl,
					`<GetStreamUri xmlns="http://www.onvif.org/ver10/media/wsdl">
            <StreamSetup>
              <Stream xmlns="http://www.onvif.org/ver10/schema">RTP-Unicast</Stream>
              <Transport xmlns="http://www.onvif.org/ver10/schema"><Protocol>RTSP</Protocol></Transport>
            </StreamSetup>
            <ProfileToken>${escapeXml(token)}</ProfileToken>
          </GetStreamUri>`,
					username,
					password,
				);
				rtspUrl = extractXmlTag(uriXml, 'Uri') || undefined;
			} catch {
				// ignore individual profile URI failure
			}

			info.profiles.push({
				name,
				token,
				encoding,
				resolution,
				rtspUrl,
			});
		}
	} catch {
		// ignore if media service unauthorized
	}

	return info;
}
