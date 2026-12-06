import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs/promises';
import mongoose from 'mongoose';
import { config as loadDotenv } from 'dotenv';
import { probeTcpPort } from '../server/services/network/ip-scanner.service';

/**
 * Live integration checks against the real hospital LAN and the real database.
 *
 * These are diagnostic tests for operators, not unit tests: they require
 * reachable cameras and a populated `cctv_cameras` collection. When neither is
 * available (CI, a developer laptop, a fresh clone) the whole suite skips
 * instead of failing, so `npm test` stays green everywhere.
 *
 * Run explicitly with:
 *   npx vitest run tests/e2e-live-integration.test.ts
 */

loadDotenv({ path: '.env', override: true });
loadDotenv({ path: '.env.local', override: true });

// Cameras used for the two distinct real-world situations on this LAN.
const OPEN_CAM_IP = process.env.CCTV_TEST_OPEN_IP || '172.16.1.229';
const AUTH_CAM_IP = process.env.CCTV_TEST_AUTH_IP || '172.16.1.112';

let CctvCamera: any;
let gateway: any;
let openCamId = '';
let authCamId = '';
let liveAvailable = false;

beforeAll(async () => {
	try {
		if (!process.env.MONGODB_URI) return;
		await mongoose.connect(process.env.MONGODB_URI, {
			serverSelectionTimeoutMS: 15000,
		});
	} catch {
		return;
	}

	try {
		CctvCamera = (await import('../server/models/CctvCamera')).default;
		gateway = await import('../server/services/network/rtsp-streaming-gateway.service');

		const openCam = await CctvCamera.findOne({ ipAddress: OPEN_CAM_IP }).lean();
		const authCam = await CctvCamera.findOne({ ipAddress: AUTH_CAM_IP }).lean();
		openCamId = String(openCam?._id || '');
		authCamId = String(authCam?._id || '');

		// Only run when the LAN is actually reachable from this machine.
		liveAvailable =
			Boolean(openCamId) && (await probeTcpPort(OPEN_CAM_IP, 554, 1500));
	} catch {
		liveAvailable = false;
	}
}, 60000);

afterAll(async () => {
	if (openCamId && gateway) gateway.stopCameraStreamProcess(openCamId);
	await mongoose.disconnect().catch(() => undefined);
});

describe('LIVE integration: repaired pipeline vs real cameras', () => {
	it('reports ffmpeg + ffprobe + MediaMTX gateway readiness', async (ctx) => {
		if (!liveAvailable) return ctx.skip();
		const caps = await gateway.getStreamingGatewayCapabilities();
		expect(caps.ffmpegAvailable).toBe(true);
		expect(caps.ffprobeAvailable).toBe(true);
	}, 30000);

	it('classifies an open camera as not requiring credentials', async (ctx) => {
		if (!liveAvailable) return ctx.skip();
		const res = await gateway.getAuthorizedCameraStreamSource(openCamId);
		expect(res.credentialOutcome).toBe('not_required');
		// Credentials are never handed to the browser.
		expect(res.authenticatedUrl).toContain(OPEN_CAM_IP);
	}, 60000);

	it('reports a precise diagnosis instead of failing silently when credentials are missing', async (ctx) => {
		if (!liveAvailable || !authCamId) return ctx.skip();
		const res = await gateway.getAuthorizedCameraStreamSource(authCamId);
		// This is the regression guard: previously this camera produced a
		// misleading "RTSP port closed" message even though port 554 was open.
		expect(['absent', 'rejected']).toContain(res.credentialOutcome);
	}, 60000);

	it('transcodes a live H.265 camera into browser-playable H.264 HLS', async (ctx) => {
		if (!liveAvailable) return ctx.skip();

		const res = await gateway.getAuthorizedCameraStreamSource(openCamId);
		const mode = await gateway.resolvePreferredPlaybackMode({
			capabilities: await gateway.getStreamingGatewayCapabilities(),
			codec: res.camera.codec,
			authenticatedStreamUrl: res.authenticatedUrl,
		});
		expect(mode.mode).toBe('hls');

		await gateway.ensureHlsStreamStarted(
			openCamId,
			res.authenticatedUrl,
			res.camera.codec,
		);

		const dir = gateway.getSafeHlsDir(openCamId);
		const playlist = await fs.readFile(`${dir}/index.m3u8`, 'utf8');
		expect(playlist).toContain('#EXTM3U');
		// Relative segment references so the browser can fetch them through the API.
		expect(playlist).toMatch(/^segment_\d+\.ts$/m);

		const seg = (await fs.readdir(dir)).find((f: string) => f.endsWith('.ts'));
		expect(seg).toBeTruthy();
		const st = await fs.stat(`${dir}/${seg}`);
		expect(st.size).toBeGreaterThan(10000);

		// Registered as active so the idle reaper leaves a watched stream alone.
		expect(gateway.isCameraStreamActive(openCamId)).toBe(true);
		expect(gateway.touchCameraStream(openCamId)).toBe(true);
	}, 90000);
});
