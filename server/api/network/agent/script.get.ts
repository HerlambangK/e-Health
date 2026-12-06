import { setHeader } from 'h3';

export default defineEventHandler((event) => {
	const reqUrl = getRequestURL(event);
	const baseOrigin = `${reqUrl.protocol}//${reqUrl.host}`;

	const script = `#!/usr/bin/env node
/**
 * e-Health Internal LAN Network Scanner & ONVIF Discovery Agent
 * Jalankan script ini di komputer/Raspberry Pi yang berada di jaringan LAN rumah sakit/klinik.
 * Tidak membutuhkan dependency npm eksternal (menggunakan Node.js >= 18 built-in modules).
 *
 * Penggunaan:
 *   AGENT_TOKEN="ehnet_xxx" SERVER_URL="${baseOrigin}" SUBNET="192.168.1.0/24" node ehealth-network-agent.mjs
 */

import dgram from 'node:dgram';
import net from 'node:net';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import crypto from 'node:crypto';
import os from 'node:os';

const execFileAsync = promisify(execFile);
const SERVER_URL = process.env.SERVER_URL || '${baseOrigin}';
const AGENT_TOKEN = process.env.AGENT_TOKEN || '';
const SUBNET = process.env.SUBNET || '192.168.1.0/24';
const INTERVAL_SEC = Number(process.env.INTERVAL_SEC || 120);

if (!AGENT_TOKEN) {
  console.error('ERROR: AGENT_TOKEN wajib diisi!');
  process.exit(1);
}

function ipToInt(ip) {
  const p = ip.split('.').map(Number);
  return ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;
}
function intToIp(n) {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

function getHostsFromCidr(cidr) {
  const [ip, prefixStr] = cidr.split('/');
  const prefix = Number(prefixStr);
  const mask = (~0 << (32 - prefix)) >>> 0;
  const netInt = (ipToInt(ip) & mask) >>> 0;
  const bcastInt = (netInt | ~mask) >>> 0;
  const hosts = [];
  for (let i = netInt + 1; i < bcastInt; i++) hosts.push(intToIp(i >>> 0));
  return hosts;
}

async function probeTcp(ip, port, timeoutMs = 400) {
  return new Promise((resolve) => {
    const s = new net.Socket();
    let done = false;
    const end = (ok) => { if (!done) { done = true; s.destroy(); resolve(ok); } };
    s.setTimeout(timeoutMs);
    s.once('connect', () => end(true));
    s.once('timeout', () => end(false));
    s.once('error', () => end(false));
    s.connect(port, ip);
  });
}

async function discoverOnvif() {
  return new Promise((resolve) => {
    const map = new Map();
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const xml = '<?xml version="1.0" encoding="UTF-8"?><e:Envelope xmlns:e="http://www.w3.org/2003/05/soap-envelope" xmlns:w="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery" xmlns:dn="http://www.onvif.org/ver10/network/wsdl"><e:Header><w:MessageID>uuid:' + crypto.randomUUID() + '</w:MessageID><w:To e:mustUnderstand="true">urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To><w:Action a:mustUnderstand="true" xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing">http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action></e:Header><e:Body><d:Probe><d:Types>dn:NetworkVideoTransmitter</d:Types></d:Probe></e:Body></e:Envelope>';
    setTimeout(() => { try { sock.close(); } catch {} resolve(map); }, 2000);
    sock.on('message', (msg, rinfo) => {
      const body = msg.toString('utf8');
      const m = body.match(/XAddrs>([^<]+)</i);
      map.set(rinfo.address, { onvifEndpoint: m ? m[1].trim().split(/\\s+/)[0] : '' });
    });
    sock.bind(0, () => {
      sock.setBroadcast(true);
      sock.send(Buffer.from(xml), 3702, '239.255.255.250');
    });
  });
}

async function discoverSadp() {
  return new Promise((resolve) => {
    const map = new Map();
    const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    const xml = '<?xml version="1.0" encoding="utf-8"?><Probe><Uuid>' + crypto.randomUUID().toUpperCase() + '</Uuid><Types>inquiry</Types></Probe>';
    setTimeout(() => { try { sock.close(); } catch {} resolve(map); }, 2000);
    sock.on('message', (msg, rinfo) => {
      const body = msg.toString('utf8');
      if (!body.includes('ProbeMatch')) return;
      const model = body.match(/<DeviceDescription>([^<]+)</i)?.[1]?.trim();
      const fw = body.match(/<SoftwareVersion>([^<]+)</i)?.[1]?.trim();
      const mac = body.match(/<MAC>([^<]+)</i)?.[1]?.trim();
      const isEzviz = /<EZVIZCode>true</i.test(body);
      map.set(rinfo.address, { modelName: model, firmwareVersion: fw, macAddress: mac, manufacturer: isEzviz ? 'EZVIZ (Hikvision)' : 'Hikvision', sadpVerified: true });
    });
    sock.bind(0, () => {
      sock.setBroadcast(true);
      sock.send(Buffer.from(xml), 37020, '239.255.255.250');
    });
  });
}

async function readArp() {
  const macMap = new Map();
  try {
    const { stdout } = await execFileAsync('arp', ['-an'], { timeout: 2000 });
    for (const line of stdout.split('\\n')) {
      const m = line.match(/\\((\\d+(?:\\.\\d+){3})\\)\\s+at\\s+([0-9a-fA-F:]+)/);
      if (m && m[2] !== '(incomplete)') macMap.set(m[1], m[2]);
    }
  } catch {}
  return macMap;
}

async function scanOnce() {
  console.log('[Agent] Scanning subnet:', SUBNET);
  const hosts = getHostsFromCidr(SUBNET);
  const [onvifMap, sadpMap] = await Promise.all([discoverOnvif(), discoverSadp()]);
  const ports = [80, 443, 554, 8000, 8080, 8554, 8899, 2020, 37777, 22];
  const devices = [];

  const batchSize = 24;
  for (let i = 0; i < hosts.length; i += batchSize) {
    const slice = hosts.slice(i, i + batchSize);
    await Promise.all(slice.map(async (ip) => {
      const open = [];
      for (const p of ports) {
        if (await probeTcp(ip, p, 350)) open.push({ port: p, protocol: 'tcp', service: String(p) });
      }
      if (open.length > 0 || onvifMap.has(ip) || sadpMap.has(ip)) {
        const hasRtsp = open.some((o) => o.port === 554 || o.port === 8554);
        const hasSdk = open.some((o) => o.port === 8000 || o.port === 8899 || o.port === 2020 || o.port === 37777);
        const sadp = sadpMap.get(ip);
        const isCctv = onvifMap.has(ip) || Boolean(sadp) || (hasRtsp && hasSdk);
        devices.push({
          ipAddress: ip,
          macAddress: sadp?.macAddress,
          manufacturer: sadp?.manufacturer,
          modelName: sadp?.modelName,
          firmwareVersion: sadp?.firmwareVersion,
          sadpVerified: Boolean(sadp),
          openServices: open,
          onvifSupported: onvifMap.has(ip),
          onvifEndpoint: onvifMap.get(ip)?.onvifEndpoint,
          rtspSupported: hasRtsp,
          deviceType: isCctv ? 'cctv' : 'unknown',
          cctvScore: (onvifMap.has(ip) ? 45 : 0) + (sadp ? 50 : 0) + (hasRtsp ? 35 : 0) + (hasSdk ? 25 : 0),
        });
      }
    }));
  }
  const arpMap = await readArp();
  for (const d of devices) {
    if (!d.macAddress && arpMap.has(d.ipAddress)) d.macAddress = arpMap.get(d.ipAddress);
  }

  const hostIp = Object.values(os.networkInterfaces()).flat().find((n) => n && n.family === 'IPv4' && !n.internal)?.address || '';
  const res = await fetch(SERVER_URL + '/api/network/agent/report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-network-agent-token': AGENT_TOKEN },
    body: JSON.stringify({ subnet: SUBNET, hostIp, devices }),
  });
  console.log('[Agent] Report status:', res.status, 'Devices:', devices.length);
}

await scanOnce();
setInterval(scanOnce, INTERVAL_SEC * 1000);
`;

	setHeader(event, 'Content-Type', 'application/javascript; charset=utf-8');
	setHeader(
		event,
		'Content-Disposition',
		'attachment; filename="ehealth-network-agent.mjs"',
	);
	return script;
});
