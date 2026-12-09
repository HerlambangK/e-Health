import { describe, expect, it } from 'vitest';
import { DroidcamRoomRegistry } from '../server/utils/droidcam-rooms';
import {
	buildIceConfiguration,
	buildVideoConstraints,
	getFallbackResolutionChain,
	sortHardwareCodecs,
} from '../utils/droidcam-webrtc';
import {
	euclideanDistance,
	findBestFaceMatch,
	formatDetectedObjectLabel,
	isValidFaceDescriptor,
} from '../utils/face-recognition';

describe('Web-Based DroidCam Room Registry & 1-to-1 Lock', () => {
	it('allows 1 sender and 1 receiver per room and enforces role lock', () => {
		const reg = new DroidcamRoomRegistry();
		const r1 = reg.join('482910', 'receiver', 'sock-rec-1');
		expect(r1.ok).toBe(true);
		expect(r1.peerSocketId).toBeNull();

		const s1 = reg.join('482910', 'sender', 'sock-snd-1');
		expect(s1.ok).toBe(true);
		expect(s1.peerSocketId).toBe('sock-rec-1');

		// 2nd sender & 2nd receiver blocked
		const s2 = reg.join('482910', 'sender', 'sock-snd-2');
		expect(s2.ok).toBe(false);
		expect(s2.errorCode).toBe('ROOM_ROLE_OCCUPIED');

		const r2 = reg.join('482910', 'receiver', 'sock-rec-2');
		expect(r2.ok).toBe(false);
		expect(r2.errorCode).toBe('ROOM_ROLE_OCCUPIED');
	});

	it('frees slot on disconnect to support phone auto-reconnect', () => {
		const reg = new DroidcamRoomRegistry();
		reg.join('991122', 'receiver', 'rec-a');
		reg.join('991122', 'sender', 'snd-a');

		const left = reg.leaveSocket('snd-a');
		expect(left).toHaveLength(1);
		expect(left[0].peerSocketId).toBe('rec-a');

		const rejoined = reg.join('991122', 'sender', 'snd-b');
		expect(rejoined.ok).toBe(true);
		expect(rejoined.peerSocketId).toBe('rec-a');
	});
});

describe('DroidCam WebRTC Constraints, Hardware Codecs & Dual-Mode ICE', () => {
	it('builds 4K/1080p constraints and fallback resolution chain', () => {
		expect(getFallbackResolutionChain('4k')).toEqual(['4k', '1080p', '720p']);
		expect(getFallbackResolutionChain('1080p')).toEqual(['1080p', '720p']);

		const c = buildVideoConstraints({
			preset: '4k',
			fps: 60,
			facingMode: 'environment',
		});
		expect((c.width as any).ideal).toBe(3840);
		expect((c.height as any).ideal).toBe(2160);
		expect((c.frameRate as any).ideal).toBe(60);
	});

	it('prioritizes hardware-accelerated codecs H.264 -> VP9 -> AV1 -> VP8', () => {
		const sorted = sortHardwareCodecs([
			{ mimeType: 'video/VP8' },
			{ mimeType: 'video/AV1' },
			{ mimeType: 'video/H264' },
			{ mimeType: 'video/VP9' },
		]);
		expect(sorted.map((c) => c.mimeType)).toEqual([
			'video/H264',
			'video/VP9',
			'video/AV1',
			'video/VP8',
		]);
	});

	it('configures Dual-Mode ICE for LAN P2P vs STUN/TURN', () => {
		const servers = [{ urls: 'stun:stun.l.google.com:19302' }];
		expect(buildIceConfiguration('lan_only', servers)).toEqual({
			iceServers: [],
			iceTransportPolicy: 'all',
		});
		expect(buildIceConfiguration('dual_auto', servers)).toEqual({
			iceServers: servers,
			iceTransportPolicy: 'all',
		});
		expect(buildIceConfiguration('turn_relay', servers)).toEqual({
			iceServers: servers,
			iceTransportPolicy: 'relay',
		});
	});
});

describe('AI Face Recognition Training Matcher & Object Label Helpers', () => {
	it('validates 128-D descriptors and matches trained profiles accurately', () => {
		const validVec = Array.from({ length: 128 }, (_, i) => (i === 0 ? 0.5 : 0.1));
		expect(isValidFaceDescriptor(validVec)).toBe(true);
		expect(isValidFaceDescriptor([0.1, 0.2])).toBe(false);

		const probeNear = Array.from({ length: 128 }, (_, i) => (i === 0 ? 0.52 : 0.1));
		const probeFar = Array.from({ length: 128 }, () => 0.9);
		expect(euclideanDistance(validVec, probeNear)).toBeLessThan(0.1);

		const matched = findBestFaceMatch(probeNear, [
			{ label: 'Dr. Budi', roleTag: 'Dokter', descriptors: [validVec] },
		]);
		expect(matched.matched).toBe(true);
		expect(matched.label).toBe('Dr. Budi');
		expect(matched.confidencePercent).toBeGreaterThanOrEqual(90);

		const unknown = findBestFaceMatch(probeFar, [
			{ label: 'Dr. Budi', roleTag: 'Dokter', descriptors: [validVec] },
		]);
		expect(unknown.matched).toBe(false);
		expect(unknown.label).toBe('Unknown');
	});

	it('formats COCO-SSD detected object classes into clear Indonesian + English labels', () => {
		expect(formatDetectedObjectLabel('cell phone')).toBe('HP / Ponsel (cell phone)');
		expect(formatDetectedObjectLabel('bottle')).toBe('Botol (bottle)');
		expect(formatDetectedObjectLabel('laptop')).toBe('Laptop (laptop)');
	});
});
