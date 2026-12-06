import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import net from 'node:net';
import crypto from 'node:crypto';
import { rtspProbe } from '../server/services/network/rtsp-streaming-gateway.service';

/**
 * Validates the RTSP Digest/Basic probe against a local server that implements
 * RFC 2617 digest verification independently (plain MD5 via node:crypto, no
 * shared code with the implementation under test).
 *
 * This matters because the probe is used to decide whether stored camera
 * credentials are accepted — a probe with broken digest math would report
 * "rejected" for correct passwords.
 */

const REALM = 'IP Camera(TEST)';
const NONCE = 'deadbeefcafe1234';
const USER = 'admin';
const PASS = 'S3cretPass!';
const URI = 'rtsp://127.0.0.1:8554/Streaming/Channels/101';

const md5 = (s: string) => crypto.createHash('md5').update(s).digest('hex');

function expectedDigestResponse(user: string, pass: string, qop: boolean, nc?: string, cnonce?: string) {
	const ha1 = md5(`${user}:${REALM}:${pass}`);
	const ha2 = md5(`DESCRIBE:${URI}`);
	if (qop && nc && cnonce) {
		return md5(`${ha1}:${NONCE}:${nc}:${cnonce}:auth:${ha2}`);
	}
	return md5(`${ha1}:${NONCE}:${ha2}`);
}

let server: net.Server;
const PORT = 8554;

beforeAll(async () => {
	server = net.createServer((socket) => {
		let buf = '';
		socket.on('data', (chunk) => {
			buf += chunk.toString('utf8');
			if (!buf.includes('\r\n\r\n')) return;

			const authLine = buf.match(/^Authorization:\s*(.+)$/im)?.[1]?.trim() || '';
			buf = '';

			if (!authLine) {
				// First request: issue the Digest challenge
				socket.write(
					`RTSP/1.0 401 Unauthorized\r\nCSeq: 1\r\n` +
					`WWW-Authenticate: Digest realm="${REALM}", nonce="${NONCE}", qop="auth"\r\n\r\n`,
				);
				return;
			}

			if (/^Digest/i.test(authLine)) {
				const get = (k: string) => authLine.match(new RegExp(`${k}="?([^",]+)"?`))?.[1] || '';
				const gotUser = get('username');
				const gotResponse = get('response');
				const gotNc = get('nc');
				const gotCnonce = get('cnonce');
				const qop = /qop=auth/i.test(authLine);
				const want = expectedDigestResponse(gotUser, PASS, qop, gotNc, gotCnonce);

				if (gotUser === USER && gotResponse === want) {
					socket.write(`RTSP/1.0 200 OK\r\nCSeq: 2\r\n\r\n`);
				} else {
					socket.write(`RTSP/1.0 401 Unauthorized\r\nCSeq: 2\r\n\r\n`);
				}
				return;
			}

			if (/^Basic/i.test(authLine)) {
				const token = authLine.split(/\s+/)[1] || '';
				const decoded = Buffer.from(token, 'base64').toString('utf8');
				if (decoded === `${USER}:${PASS}`) {
					socket.write(`RTSP/1.0 200 OK\r\nCSeq: 2\r\n\r\n`);
				} else {
					socket.write(`RTSP/1.0 401 Unauthorized\r\nCSeq: 2\r\n\r\n`);
				}
			}
		});
		socket.on('error', () => undefined);
	});
	await new Promise<void>((r) => server.listen(PORT, '127.0.0.1', () => r()));
});

afterAll(async () => {
	await new Promise<void>((r) => server.close(() => r()));
});

describe('RTSP digest probe correctness (guards credential-verification accuracy)', () => {
	it('reports auth_required when no credentials are supplied', async () => {
		expect(await rtspProbe('127.0.0.1', PORT, URI)).toBe('auth_required');
	}, 15000);

	it('ACCEPTS the correct password (proves digest math is correct)', async () => {
		const r = await rtspProbe('127.0.0.1', PORT, URI, { username: USER, password: PASS });
		expect(r).toBe('ok');
	}, 15000);

	it('REJECTS a wrong password', async () => {
		const r = await rtspProbe('127.0.0.1', PORT, URI, { username: USER, password: 'wrong' });
		expect(r).toBe('auth_failed');
	}, 15000);

	it('rejects a wrong username', async () => {
		const r = await rtspProbe('127.0.0.1', PORT, URI, { username: 'root', password: PASS });
		expect(r).toBe('auth_failed');
	}, 15000);

	it('handles a non-existent host without hanging', async () => {
		const r = await rtspProbe('127.0.0.1', 1, URI, { username: USER, password: PASS }, 1500);
		expect(r).toBe('error');
	}, 15000);
});
