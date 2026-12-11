import { describe, expect, it } from 'vitest';
import { DroidcamRoomRegistry } from '../server/utils/droidcam-rooms';
import {
	buildIceConfiguration,
	buildVideoConstraints,
	getFallbackResolutionChain,
	sortHardwareCodecs,
} from '../utils/droidcam-webrtc';
import {
	computeObjectGridEmbeddingFromRgba,
	euclideanDistance,
	findBestFaceMatch,
	findBestObjectMatch,
	formatDetectedObjectLabel,
	isValidFaceDescriptor,
	isValidObjectEmbedding,
	tightenFaceBoundingBox,
	estimateHeadDirection,
} from '../utils/face-recognition';
import {
	interpolateTracksForFrame,
	updateSmoothTracks,
} from '../utils/ai-tracker';
import { computeContainRect } from '../utils/overlay-layout';
import {
	enhanceRgbaForOcr,
	filterHighAccuracyOcrLines,
	stabilizeOcrLines,
} from '../utils/ocr-preprocess';
import { DUMMY_OBJECT_PRESETS } from '../server/data/droidcam-dummy-objects';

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

	it('applies EMA box smoothing and grace-period hold to prevent AI bounding-box blink', () => {
		const t0 = 1000;
		const frame1 = updateSmoothTracks(
			[],
			[
				{
					kind: 'face',
					label: 'Dr. Budi',
					badgeText: 'Dr. Budi (92%)',
					confidencePercent: 92,
					x: 100,
					y: 100,
					width: 120,
					height: 120,
					color: '#10b981',
				},
			],
			t0,
		);
		expect(frame1).toHaveLength(1);
		const trackId = frame1[0].trackId;

		// Next detection moves +40px; EMA smoothFactor=0.35 moves gradually (100 -> 114, NOT jumping to 140)
		const frame2 = updateSmoothTracks(
			frame1,
			[
				{
					kind: 'face',
					label: 'Dr. Budi',
					badgeText: 'Dr. Budi (93%)',
					confidencePercent: 93,
					x: 140,
					y: 100,
					width: 120,
					height: 120,
					color: '#10b981',
				},
			],
			t0 + 150,
			{ smoothFactor: 0.35 },
		);
		expect(frame2[0].trackId).toBe(trackId);
		expect(frame2[0].x).toBe(114);

		// Missed inference frame within 650ms grace window MUST retain track (zero blink!)
		const frame3Missed = updateSmoothTracks(frame2, [], t0 + 350, { graceTtlMs: 650 });
		expect(frame3Missed).toHaveLength(1);
		expect(frame3Missed[0].trackId).toBe(trackId);

		// rAF interpolation glides rendered box smoothly toward target
		interpolateTracksForFrame(frame3Missed, 0.5);
		expect(frame3Missed[0].x).toBe(127);

		// Expired past graceTtlMs (> 650ms) removes track cleanly
		const frame4Expired = updateSmoothTracks(frame3Missed, [], t0 + 900, { graceTtlMs: 650 });
		expect(frame4Expired).toHaveLength(0);
	});

	it('tightens face bounding boxes around 68 landmarks and matches custom 64-D object profiles', () => {
		const fakeLandmarks: Array<{ x: number; y: number }> = [];
		// 0..16 jawline: x from 140..220, y up to 230
		for (let i = 0; i <= 16; i++) {
			fakeLandmarks.push({ x: 140 + i * 5, y: 180 + (i === 8 ? 50 : 25) });
		}
		// 17..26 eyebrows: y around 135
		for (let i = 0; i < 10; i++) {
			fakeLandmarks.push({ x: 150 + i * 6, y: 135 });
		}

		const tight = tightenFaceBoundingBox({ x: 100, y: 90, width: 180, height: 220 }, fakeLandmarks);
		expect(tight.x).toBeGreaterThan(100);
		expect(tight.width).toBeLessThan(120);
		expect(tight.height).toBeLessThan(150);
		// The tight box must stay visually centered on the face.
		expect(tight.x + tight.width / 2).toBeCloseTo((140 + 220) / 2, 5);
		expect(tight.y + tight.height / 2).toBeCloseTo((135 + 230) / 2, 5);

		const rgba = new Uint8ClampedArray(16 * 16 * 4);
		for (let i = 0; i < 16 * 16; i++) {
			rgba[i * 4] = 40;
			rgba[i * 4 + 1] = 180;
			rgba[i * 4 + 2] = 90;
			rgba[i * 4 + 3] = 255;
		}
		const emb = computeObjectGridEmbeddingFromRgba(rgba, 16, 16);
		expect(isValidObjectEmbedding(emb)).toBe(true);

		const objMatch = findBestObjectMatch(emb, 'bottle', [
			{ label: 'Botol Reagen A', categoryTag: 'Alat Lab', cocoClassHint: 'bottle', embeddings: [emb] },
		]);
		expect(objMatch.matched).toBe(true);
		expect(objMatch.label).toBe('Botol Reagen A');
		expect(objMatch.confidencePercent).toBeGreaterThanOrEqual(95);
	});

	it('detects left/right head turns from 68 landmarks for multi-angle training', () => {
		const makeLandmarks = (noseX: number) => {
			const points = Array.from({ length: 68 }, () => ({ x: 110, y: 100 }));
			for (let i = 36; i <= 41; i++) points[i] = { x: 100, y: 100 };
			for (let i = 42; i <= 47; i++) points[i] = { x: 120, y: 100 };
			points[30] = { x: noseX, y: 115 };
			return points;
		};

		expect(estimateHeadDirection(makeLandmarks(110)).direction).toBe('depan');
		// Nose toward image left = the user turned to their right.
		expect(estimateHeadDirection(makeLandmarks(100)).direction).toBe('kanan');
		expect(estimateHeadDirection(makeLandmarks(120)).direction).toBe('kiri');
		expect(estimateHeadDirection(undefined).direction).toBe('depan');
	});

	it('provides 6 valid dummy object presets with SVG preview thumbnails and 64-D embeddings', () => {
		expect(DUMMY_OBJECT_PRESETS).toHaveLength(6);
		for (const item of DUMMY_OBJECT_PRESETS) {
			expect(item.label.length).toBeGreaterThan(3);
			expect(item.thumbnailDataUrl.startsWith('data:image/svg+xml;base64,')).toBe(true);
			expect(item.embeddings.length).toBeGreaterThanOrEqual(2);
			expect(item.embeddings.every((vec) => isValidObjectEmbedding(vec))).toBe(true);
		}
	});
});

describe('OCR Text Detection Helpers', () => {
	it('enhances low-contrast RGBA frames for OCR without breaking alpha', () => {
		const width = 8;
		const height = 8;
		const rgba = new Uint8ClampedArray(width * height * 4);
		for (let i = 0; i < width * height; i++) {
			rgba[i * 4] = 90;
			rgba[i * 4 + 1] = 120;
			rgba[i * 4 + 2] = 70;
			rgba[i * 4 + 3] = 255;
		}

		enhanceRgbaForOcr(rgba, width, height);

		for (let i = 0; i < width * height; i++) {
			expect(rgba[i * 4]).toBe(rgba[i * 4 + 1]);
			expect(rgba[i * 4 + 1]).toBe(rgba[i * 4 + 2]);
			expect(rgba[i * 4 + 3]).toBe(255);
		}
	});

	it('filters noisy/low-confidence OCR lines and rescales boxes back to video pixels', () => {
		const lines = filterHighAccuracyOcrLines(
			[
				{ text: '  STETOSKOP  ', confidence: 88, bbox: { x0: 10, y0: 20, x1: 110, y1: 40 } },
				{ text: '---', confidence: 92, bbox: { x0: 0, y0: 0, x1: 20, y1: 20 } },
				{ text: 'low', confidence: 20, bbox: { x0: 0, y0: 0, x1: 20, y1: 20 } },
			],
			{ minConfidence: 60, scaleX: 2, scaleY: 2 },
		);

		expect(lines).toHaveLength(1);
		expect(lines[0].text).toBe('STETOSKOP');
		expect(lines[0].x).toBe(20);
		expect(lines[0].y).toBe(40);
		expect(lines[0].width).toBe(200);
		expect(lines[0].height).toBe(40);
	});

	it('offsets OCR boxes when only a cropped region (ROI) was recognized', () => {
		const lines = filterHighAccuracyOcrLines(
			[
				{ text: 'IGD', confidence: 90, bbox: { x0: 10, y0: 8, x1: 60, y1: 28 } },
			],
			{ minConfidence: 60, scaleX: 2, scaleY: 2, offsetX: 120, offsetY: 240 },
		);

		expect(lines).toHaveLength(1);
		expect(lines[0].x).toBe(140);
		expect(lines[0].y).toBe(256);
		expect(lines[0].width).toBe(100);
		expect(lines[0].height).toBe(40);
	});

	it('holds the last stable text for a couple of missed frames before clearing', () => {
		const previous = [
			{ text: 'RUANG PERIKSA 1', confidence: 90, x: 10, y: 20, width: 120, height: 30 },
		];
		expect(stabilizeOcrLines(previous, [], 0)).toEqual(previous);
		expect(stabilizeOcrLines(previous, [], 2)).toEqual(previous);
		expect(stabilizeOcrLines(previous, [], 3)).toEqual([]);

		const latest = [
			{ text: 'RUANG PERIKSA 2', confidence: 91, x: 12, y: 22, width: 118, height: 28 },
		];
		expect(stabilizeOcrLines(previous, latest, 1)).toEqual(latest);
	});
});

describe('Overlay Layout Helpers', () => {
	it('computes object-contain letterboxing so AI boxes stay aligned', () => {
		// 16:9 video inside a 4:3 container -> vertical letterbox.
		const wide = computeContainRect(640, 480, 1920, 1080);
		expect(wide.width).toBe(640);
		expect(wide.height).toBeCloseTo(360, 5);
		expect(wide.x).toBe(0);
		expect(wide.y).toBeCloseTo(60, 5);

		// Portrait video inside a landscape container -> horizontal pillarbox.
		const portrait = computeContainRect(640, 480, 1080, 1920);
		expect(portrait.height).toBe(480);
		expect(portrait.width).toBeCloseTo(270, 5);
		expect(portrait.x).toBeCloseTo(185, 5);
		expect(portrait.y).toBe(0);
	});

	it('returns an empty rect for invalid dimensions instead of producing NaN boxes', () => {
		expect(computeContainRect(0, 480, 1920, 1080)).toEqual({
			x: 0,
			y: 0,
			width: 0,
			height: 0,
		});
	});
});
