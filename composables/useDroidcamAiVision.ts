import {
	interpolateTracksForFrame,
	updateSmoothTracks,
	type RawAiDetectionBox,
	type SmoothedAiTrack,
} from '~/utils/ai-tracker';
import {
	computeObjectGridEmbeddingFromRgba,
	estimateHeadDirection,
	findBestFaceMatch,
	findBestObjectMatch,
	formatDetectedObjectLabel,
	tightenFaceBoundingBox,
	type FaceHeadDirection,
} from '~/utils/face-recognition';
import {
	enhanceRgbaForOcr,
	filterHighAccuracyOcrLines,
	stabilizeOcrLines,
	type DetectedTextSummary,
} from '~/utils/ocr-preprocess';
import { computeContainRect } from '~/utils/overlay-layout';

export interface DetectedFaceSummary {
	label: string;
	matched: boolean;
	confidencePercent: number;
	expression?: string;
	direction?: FaceHeadDirection;
}

export interface DetectedObjectSummary {
	className: string;
	displayLabel: string;
	customMatched?: boolean;
	score: number;
}

export interface AiModelConfig {
	faceThreshold: number;
	detectorInputSize: number;
	minScore: number;
	cocoScoreThreshold: number;
	faceDetectorEngine?: 'ssd_mobilenetv1' | 'tiny_face';
	cocoModelBase?: 'mobilenet_v2' | 'lite_mobilenet_v2';
	excludePersonInObjectMode?: boolean;
	objectThreshold?: number;
	ocrMinConfidence?: number;
	ocrIntervalMs?: number;
	ocrLanguages?: string;
	absenceTimeoutMs?: number;
	customModelLabel?: string;
	customModelNotes?: string;
}

export type CameraPresenceStatus = 'IDLE' | 'PRESENT' | 'LEFT_CAMERA' | 'NO_TARGET';

const MODEL_URL = '/models/face-api';

// Detection input is deliberately downscaled. Face/COCO models resize their
// input to < 640px anyway, so inferring on a full 1080p/4K frame only wastes
// GPU bandwidth and blocks the main thread.
const INFERENCE_MAX_DIM = 640;
const OCR_MAX_DIM = 640;

// Separate cadences keep the lighter face pipeline responsive while the
// heavier object/OCR pipelines run in the background.
const TINY_FACE_INTERVAL_MS = 150;
const SSD_FACE_INTERVAL_MS = 220;
const OBJECT_INTERVAL_MS = 360;

// OCR: a full-frame scan discovers new text, while subsequent scans only
// re-read the area where text was last seen. This keeps the worker responsive
// (tracked text can update at ~4-5 fps) without OCR-ing the whole frame each time.
const OCR_ROI_INTERVAL_MS = 200;
const OCR_FULL_SCAN_MIN_INTERVAL_MS = 1200;
const MIN_FULL_OCR_INTERVAL_MS = 500;
const OCR_ROI_PADDING_RATIO = 0.16;
const OCR_ROI_MIN_PADDING = 16;
const OCR_ROI_MAX_PADDING = 80;

const OVERLAY_MAX_FPS = 30;
const OVERLAY_DPR_CAP = 2;

const MAX_OBJECT_BOXES = 8;
const MAX_CUSTOM_OBJECT_MATCHES = 4;

const PRESENCE_TICK_MS = 500;
const PRESENCE_LABEL_TTL_MS = 6000;

interface ScaledFrame {
	canvas: HTMLCanvasElement;
	scaleX: number;
	scaleY: number;
	width: number;
	height: number;
}

// Reused scratch canvas for object/training crops. Re-creating a canvas and
// calling toDataURL() for every object on every frame was the largest source
// of GC pressure and frame drops.
let cropScratchCanvas: HTMLCanvasElement | null = null;
let cropScratchCtx: CanvasRenderingContext2D | null = null;

function extractCropEmbedding(
	source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
	box?: { x: number; y: number; width: number; height: number },
	options?: { includeThumbnail?: boolean },
): { embedding: number[]; thumbnailDataUrl: string } {
	const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
	const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
	const sx = box ? Math.max(0, Math.floor(box.x)) : Math.floor(srcW * 0.15);
	const sy = box ? Math.max(0, Math.floor(box.y)) : Math.floor(srcH * 0.15);
	const sw = box
		? Math.max(16, Math.min(srcW - sx, Math.floor(box.width)))
		: Math.max(16, Math.floor(srcW * 0.7));
	const sh = box
		? Math.max(16, Math.min(srcH - sy, Math.floor(box.height)))
		: Math.max(16, Math.floor(srcH * 0.7));

	if (!cropScratchCanvas) {
		cropScratchCanvas = document.createElement('canvas');
		cropScratchCanvas.width = 48;
		cropScratchCanvas.height = 48;
		cropScratchCtx = cropScratchCanvas.getContext('2d', { willReadFrequently: true });
	}
	if (!cropScratchCtx) return { embedding: new Array(64).fill(0), thumbnailDataUrl: '' };

	cropScratchCtx.drawImage(source, sx, sy, sw, sh, 0, 0, 48, 48);
	const imgData = cropScratchCtx.getImageData(0, 0, 48, 48);
	const embedding = computeObjectGridEmbeddingFromRgba(imgData.data, 48, 48);
	const thumbnailDataUrl = options?.includeThumbnail
		? cropScratchCanvas.toDataURL('image/jpeg', 0.72)
		: '';
	return { embedding, thumbnailDataUrl };
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const url = URL.createObjectURL(file);
		const img = new Image();
		img.onload = () => {
			URL.revokeObjectURL(url);
			resolve(img);
		};
		img.onerror = () => {
			URL.revokeObjectURL(url);
			reject(new Error('Gagal membaca file gambar'));
		};
		img.src = url;
	});
}

export function useDroidcamAiVision(options: {
	getVideo: () => HTMLVideoElement | null;
	getCanvas: () => HTMLCanvasElement | null;
	isMirrored: () => boolean;
	isStreamActive: () => boolean;
}) {
	const toast = useToast();

	const aiFaceEnabled = ref(false);
	const aiObjectEnabled = ref(false);
	const aiTextEnabled = ref(false);
	const loadingFaceModel = ref(false);
	const loadingObjectModel = ref(false);
	const loadingTextModel = ref(false);
	const textModelProgress = ref(0);
	const textModelStatus = ref('');
	const ocrBusy = ref(false);
	const trainingBusy = ref(false);
	const trainedProfiles = ref<any[]>([]);
	const trainedObjectProfiles = ref<any[]>([]);
	const detectedFacesList = ref<DetectedFaceSummary[]>([]);
	const faceDirection = ref<FaceHeadDirection | null>(null);
	const detectedObjectsList = ref<DetectedObjectSummary[]>([]);
	const detectedTextList = ref<DetectedTextSummary[]>([]);
	const detectedTextFullText = ref('');
	const modelConfig = ref<AiModelConfig>({
		faceThreshold: 0.5,
		detectorInputSize: 416,
		minScore: 0.55,
		cocoScoreThreshold: 0.55,
		faceDetectorEngine: 'ssd_mobilenetv1',
		cocoModelBase: 'mobilenet_v2',
		excludePersonInObjectMode: true,
		objectThreshold: 0.78,
		ocrMinConfidence: 58,
		ocrIntervalMs: 1200,
		ocrLanguages: 'eng+ind',
		absenceTimeoutMs: 2500,
	});

	// Presence / Absence State
	const presenceStatus = ref<CameraPresenceStatus>('IDLE');
	const absenceAlert = ref(false);
	const absenceMessage = ref('');
	const absentSeconds = ref(0);
	const lastSeenSummary = ref('');

	let faceapiMod: any = null;
	let faceModelsLoaded = false;
	let faceApiLoadPromise: Promise<any> | null = null;
	let loadedDetectorEngine = '';
	let loadedLandmarkEngine = '';
	let faceExpressionLoaded = false;
	let faceRecognitionLoaded = false;
	let faceRecognitionLoadPromise: Promise<void> | null = null;

	let cocoModel: any = null;
	let loadedCocoBase: string | null = null;
	let cocoLoadPromise: Promise<any> | null = null;

	let ocrWorker: any = null;
	let loadedOcrLangs = '';
	let ocrLoadPromise: Promise<any> | null = null;
	let textBoxes: DetectedTextSummary[] = [];
	let textMissCount = 0;
	let lastFullOcrAtMs = 0;
	let forceFullOcrScan = true;
	let nextOcrDelayMs = OCR_ROI_INTERVAL_MS;

	let faceTracks: SmoothedAiTrack[] = [];
	let objectTracks: SmoothedAiTrack[] = [];

	let faceFrameCanvas: HTMLCanvasElement | null = null;
	let faceFrameCtx: CanvasRenderingContext2D | null = null;
	let objectFrameCanvas: HTMLCanvasElement | null = null;
	let objectFrameCtx: CanvasRenderingContext2D | null = null;
	let ocrCanvas: HTMLCanvasElement | null = null;
	let ocrCtx: CanvasRenderingContext2D | null = null;
	let ocrRoiCanvas: HTMLCanvasElement | null = null;
	let ocrRoiCtx: CanvasRenderingContext2D | null = null;

	let rafHandle: number | null = null;
	let lastOverlayRenderAt = 0;

	let faceLoopTimer: ReturnType<typeof setTimeout> | null = null;
	let objectLoopTimer: ReturnType<typeof setTimeout> | null = null;
	let ocrLoopTimer: ReturnType<typeof setTimeout> | null = null;
	let faceLoopGeneration = 0;
	let objectLoopGeneration = 0;
	let ocrLoopGeneration = 0;
	let presenceTimer: ReturnType<typeof setInterval> | null = null;
	let faceInferenceBusy = false;
	let objectInferenceBusy = false;

	let latestFaceLabels: string[] = [];
	let latestObjectLabels: string[] = [];
	let lastFaceResultAt = 0;
	let lastObjectResultAt = 0;

	let visibilityListenerBound = false;

	let lastTargetSeenAtMs = 0;
	let aiMonitoringStartedAtMs = 0;
	let hadTargetInSession = false;
	let lastSeenTargetLabel = '';

	async function loadTrainedFaces() {
		try {
			const res: any = await $fetch('/api/droidcam/faces');
			trainedProfiles.value = res?.data?.profiles || [];
			trainedObjectProfiles.value = res?.data?.objectProfiles || [];
			if (res?.data?.config) {
				modelConfig.value = { ...modelConfig.value, ...res.data.config };
			}
		} catch {
			trainedProfiles.value = [];
			trainedObjectProfiles.value = [];
		}
	}

	async function loadTrainedObjects() {
		try {
			const res: any = await $fetch('/api/droidcam/objects');
			trainedObjectProfiles.value = res?.data?.objects || [];
		} catch {
			trainedObjectProfiles.value = [];
		}
	}

	function getFaceFrameBuffer(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
		if (!faceFrameCanvas) {
			faceFrameCanvas = document.createElement('canvas');
			faceFrameCtx = faceFrameCanvas.getContext('2d', {
				alpha: false,
				willReadFrequently: false,
			});
		}
		return faceFrameCanvas && faceFrameCtx ? { canvas: faceFrameCanvas, ctx: faceFrameCtx } : null;
	}

	function getObjectFrameBuffer(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
		if (!objectFrameCanvas) {
			objectFrameCanvas = document.createElement('canvas');
			objectFrameCtx = objectFrameCanvas.getContext('2d', {
				alpha: false,
				willReadFrequently: false,
			});
		}
		return objectFrameCanvas && objectFrameCtx
			? { canvas: objectFrameCanvas, ctx: objectFrameCtx }
			: null;
	}

	function getOcrBuffer(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
		if (!ocrCanvas) {
			ocrCanvas = document.createElement('canvas');
			ocrCtx = ocrCanvas.getContext('2d', { willReadFrequently: true });
		}
		return ocrCanvas && ocrCtx ? { canvas: ocrCanvas, ctx: ocrCtx } : null;
	}

	function getOcrRoiBuffer(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
		if (!ocrRoiCanvas) {
			ocrRoiCanvas = document.createElement('canvas');
			ocrRoiCtx = ocrRoiCanvas.getContext('2d', { willReadFrequently: true });
		}
		return ocrRoiCanvas && ocrRoiCtx ? { canvas: ocrRoiCanvas, ctx: ocrRoiCtx } : null;
	}

	function drawScaledVideo(
		video: HTMLVideoElement,
		buffer: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D },
		maxDim: number,
	): ScaledFrame | null {
		const vw = video.videoWidth;
		const vh = video.videoHeight;
		if (!vw || !vh) return null;

		const scale = Math.min(1, maxDim / Math.max(vw, vh));
		const width = Math.max(2, Math.round(vw * scale));
		const height = Math.max(2, Math.round(vh * scale));

		if (buffer.canvas.width !== width) buffer.canvas.width = width;
		if (buffer.canvas.height !== height) buffer.canvas.height = height;
		buffer.ctx.drawImage(video, 0, 0, width, height);

		return {
			canvas: buffer.canvas,
			scaleX: vw / width,
			scaleY: vh / height,
			width,
			height,
		};
	}

	function drawScaledRegion(
		video: HTMLVideoElement,
		buffer: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D },
		region: { x: number; y: number; width: number; height: number },
		maxDim: number,
	): ScaledFrame | null {
		const vw = video.videoWidth;
		const vh = video.videoHeight;
		if (!vw || !vh || region.width <= 0 || region.height <= 0) return null;

		const regionMax = Math.max(region.width, region.height);
		// Small crops are upscaled a bit so LSTM OCR still gets readable
		// glyphs; large crops are downscaled to keep the worker fast.
		const scale =
			regionMax < 320
				? Math.min(2, 320 / regionMax)
				: Math.min(1, maxDim / regionMax);
		const width = Math.max(8, Math.round(region.width * scale));
		const height = Math.max(8, Math.round(region.height * scale));

		if (buffer.canvas.width !== width) buffer.canvas.width = width;
		if (buffer.canvas.height !== height) buffer.canvas.height = height;
		buffer.ctx.drawImage(
			video,
			region.x,
			region.y,
			region.width,
			region.height,
			0,
			0,
			width,
			height,
		);

		return {
			canvas: buffer.canvas,
			scaleX: region.width / width,
			scaleY: region.height / height,
			width,
			height,
		};
	}

	function computeOcrRoi(
		video: HTMLVideoElement,
	): { x: number; y: number; width: number; height: number } | null {
		if (!textBoxes.length) return null;
		const vw = video.videoWidth;
		const vh = video.videoHeight;
		if (!vw || !vh) return null;

		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		for (const box of textBoxes) {
			if (!Number.isFinite(box.x) || !Number.isFinite(box.y)) continue;
			minX = Math.min(minX, box.x);
			minY = Math.min(minY, box.y);
			maxX = Math.max(maxX, box.x + box.width);
			maxY = Math.max(maxY, box.y + box.height);
		}
		if (!Number.isFinite(minX) || !Number.isFinite(maxX)) return null;

		const spanX = Math.max(1, maxX - minX);
		const spanY = Math.max(1, maxY - minY);
		const pad = Math.min(
			OCR_ROI_MAX_PADDING,
			Math.max(OCR_ROI_MIN_PADDING, Math.max(spanX, spanY) * OCR_ROI_PADDING_RATIO),
		);

		const x = Math.max(0, Math.floor(minX - pad));
		const y = Math.max(0, Math.floor(minY - pad));
		const right = Math.min(vw, Math.ceil(maxX + pad));
		const bottom = Math.min(vh, Math.ceil(maxY + pad));
		const width = Math.max(16, right - x);
		const height = Math.max(16, bottom - y);

		// Even when text covers most of the frame, cropping to its union is
		// still no larger than a full scan and keeps the fast refresh cadence.
		return { x, y, width, height };
	}

	async function ensureFaceApiLoaded() {
		const engine =
			modelConfig.value.faceDetectorEngine === 'tiny_face'
				? 'tiny_face'
				: 'ssd_mobilenetv1';

		if (
			faceModelsLoaded &&
			faceapiMod &&
			loadedDetectorEngine === engine &&
			loadedLandmarkEngine === engine &&
			faceExpressionLoaded
		) {
			return faceapiMod;
		}
		if (faceApiLoadPromise) return faceApiLoadPromise;

		loadingFaceModel.value = true;
		faceApiLoadPromise = (async () => {
			if (!faceapiMod) faceapiMod = await import('@vladmandic/face-api');
			const tf = faceapiMod.tf;
			if (tf?.ready) await tf.ready();

			const tasks: Promise<unknown>[] = [];
			if (loadedDetectorEngine !== engine) {
				const detector =
					engine === 'tiny_face'
						? faceapiMod.nets.tinyFaceDetector
						: faceapiMod.nets.ssdMobilenetv1;
				tasks.push(
					detector.loadFromUri(MODEL_URL).then(() => {
						loadedDetectorEngine = engine;
					}),
				);
			}
			if (loadedLandmarkEngine !== engine) {
				const landmarks =
					engine === 'tiny_face'
						? faceapiMod.nets.faceLandmark68TinyNet
						: faceapiMod.nets.faceLandmark68Net;
				tasks.push(
					landmarks.loadFromUri(MODEL_URL).then(() => {
						loadedLandmarkEngine = engine;
					}),
				);
			}
			if (!faceExpressionLoaded) {
				tasks.push(
					faceapiMod.nets.faceExpressionNet.loadFromUri(MODEL_URL).then(() => {
						faceExpressionLoaded = true;
					}),
				);
			}

			await Promise.all(tasks);
			faceModelsLoaded =
				loadedDetectorEngine === engine &&
				loadedLandmarkEngine === engine &&
				faceExpressionLoaded;
			return faceapiMod;
		})().finally(() => {
			loadingFaceModel.value = false;
			faceApiLoadPromise = null;
		});

		return faceApiLoadPromise;
	}

	async function ensureFaceRecognitionNetLoaded() {
		if (faceRecognitionLoaded || !faceapiMod) return;
		if (!faceRecognitionLoadPromise) {
			faceRecognitionLoadPromise = faceapiMod.nets.faceRecognitionNet
				.loadFromUri(MODEL_URL)
				.then(() => {
					faceRecognitionLoaded = true;
				})
				.finally(() => {
					faceRecognitionLoadPromise = null;
				});
		}
		await faceRecognitionLoadPromise;
	}

	async function ensureCocoModelLoaded() {
		const desiredBase = modelConfig.value.cocoModelBase || 'mobilenet_v2';
		if (cocoModel && loadedCocoBase === desiredBase) return cocoModel;
		if (cocoLoadPromise) return cocoLoadPromise;

		loadingObjectModel.value = true;
		cocoLoadPromise = (async () => {
			const tf = await import('@tensorflow/tfjs');
			if (tf?.ready) await tf.ready();
			const cocoSsd = await import('@tensorflow-models/coco-ssd');
			const model = await cocoSsd.load({ base: desiredBase });
			cocoModel = model;
			loadedCocoBase = desiredBase;
			return model;
		})().finally(() => {
			loadingObjectModel.value = false;
			cocoLoadPromise = null;
		});

		const model = await cocoLoadPromise;
		if (loadedCocoBase !== desiredBase) return ensureCocoModelLoaded();
		return model;
	}

	async function ensureOcrWorker() {
		const langs = (modelConfig.value.ocrLanguages || 'eng+ind').trim() || 'eng+ind';
		if (ocrWorker && loadedOcrLangs === langs) return ocrWorker;
		if (ocrLoadPromise) return ocrLoadPromise;

		loadingTextModel.value = true;
		textModelProgress.value = 0;
		textModelStatus.value = 'Memuat model OCR...';
		ocrLoadPromise = (async () => {
			if (ocrWorker) {
				await ocrWorker.terminate().catch(() => {});
				ocrWorker = null;
				loadedOcrLangs = '';
			}
			const tesseract = await import('tesseract.js');
			const worker = await tesseract.createWorker(langs, undefined, {
				logger: (m: any) => {
					if (typeof m?.progress === 'number') {
						textModelProgress.value = Math.round(m.progress * 100);
					}
					if (m?.status) textModelStatus.value = String(m.status);
				},
			});
			// Preserve spacing and avoid DPI auto-detection overhead.
			await worker
				.setParameters({
					preserve_interword_spaces: '1',
					user_defined_dpi: '96',
				})
				.catch(() => {});
			ocrWorker = worker;
			loadedOcrLangs = langs;
			return worker;
		})().finally(() => {
			loadingTextModel.value = false;
			ocrLoadPromise = null;
		});

		return ocrLoadPromise;
	}

	function buildFaceDetectorOptions(fapi: any, overrideMinScore?: number) {
		const minScore = overrideMinScore ?? Math.min(modelConfig.value.minScore ?? 0.45, 0.5);
		if (modelConfig.value.faceDetectorEngine === 'tiny_face') {
			return new fapi.TinyFaceDetectorOptions({
				inputSize: modelConfig.value.detectorInputSize || 416,
				scoreThreshold: minScore,
			});
		}
		return new fapi.SsdMobilenetv1Options({
			minConfidence: minScore,
		});
	}

	function resetPresenceTrackingIfIdle() {
		if (!aiFaceEnabled.value && !aiObjectEnabled.value) {
			presenceStatus.value = 'IDLE';
			absenceAlert.value = false;
			absenceMessage.value = '';
			absentSeconds.value = 0;
			hadTargetInSession = false;
			lastTargetSeenAtMs = 0;
			aiMonitoringStartedAtMs = 0;
		} else if (!aiMonitoringStartedAtMs) {
			aiMonitoringStartedAtMs = Date.now();
		}
	}

	function updatePresenceState(now: number, detectedLabels: string[]) {
		if (!aiFaceEnabled.value && !aiObjectEnabled.value) {
			resetPresenceTrackingIfIdle();
			return;
		}
		if (!aiMonitoringStartedAtMs) aiMonitoringStartedAtMs = now;

		if (detectedLabels.length > 0) {
			lastTargetSeenAtMs = now;
			hadTargetInSession = true;
			lastSeenTargetLabel = detectedLabels[0];
			presenceStatus.value = 'PRESENT';
			absenceAlert.value = false;
			absenceMessage.value = '';
			absentSeconds.value = 0;
			lastSeenSummary.value = `${detectedLabels.join(', ')} • Aktif di kamera`;
			return;
		}

		const referenceMs = lastTargetSeenAtMs || aiMonitoringStartedAtMs;
		const elapsedMs = Math.max(0, now - referenceMs);
		const thresholdMs = modelConfig.value.absenceTimeoutMs || 2500;
		const sec = Math.floor(elapsedMs / 1000);
		absentSeconds.value = sec;

		if (lastSeenTargetLabel) {
			lastSeenSummary.value = `Terakhir: ${lastSeenTargetLabel} (${sec} dtk lalu)`;
		} else {
			lastSeenSummary.value = `Menunggu objek/wajah (${sec} dtk)`;
		}

		if (elapsedMs >= thresholdMs) {
			absenceAlert.value = true;
			if (hadTargetInSession) {
				presenceStatus.value = 'LEFT_CAMERA';
				absenceMessage.value = `Meninggalkan Kamera! "${lastSeenTargetLabel || 'Subjek'}" tidak terdeteksi selama ${sec} detik.`;
			} else {
				presenceStatus.value = 'NO_TARGET';
				absenceMessage.value = `Tidak Ada Wajah / Benda Terdeteksi selama ${sec} detik.`;
			}
		}
	}

	function refreshPresence(now = Date.now()) {
		if (!aiFaceEnabled.value && !aiObjectEnabled.value) {
			resetPresenceTrackingIfIdle();
			return;
		}

		const labels: string[] = [];
		if (
			aiFaceEnabled.value &&
			now - lastFaceResultAt <= PRESENCE_LABEL_TTL_MS &&
			latestFaceLabels.length
		) {
			labels.push(...latestFaceLabels);
		}
		if (
			aiObjectEnabled.value &&
			now - lastObjectResultAt <= PRESENCE_LABEL_TTL_MS &&
			latestObjectLabels.length
		) {
			labels.push(...latestObjectLabels);
		}
		updatePresenceState(now, labels);
	}

	function isHidden() {
		return typeof document !== 'undefined' && document.hidden;
	}

	function getReadyVideo(): HTMLVideoElement | null {
		const video = options.getVideo();
		if (
			!video ||
			!options.isStreamActive() ||
			video.readyState < 2 ||
			video.videoWidth === 0 ||
			video.videoHeight === 0
		) {
			return null;
		}
		return video;
	}

	async function runTextDetectionStep() {
		if (!aiTextEnabled.value || ocrBusy.value || !ocrWorker) return;
		const video = getReadyVideo();
		if (!video) return;

		const now = Date.now();
		const fullScanInterval = Math.max(
			MIN_FULL_OCR_INTERVAL_MS,
			modelConfig.value.ocrIntervalMs || 1200,
		);
		const discoveryInterval = Math.max(
			OCR_FULL_SCAN_MIN_INTERVAL_MS,
			fullScanInterval,
		);
		const sinceFullScan = now - lastFullOcrAtMs;
		const fullScanDue =
			forceFullOcrScan ||
			textBoxes.length === 0 ||
			sinceFullScan >= discoveryInterval;

		// Full scans discover new text (and follow the admin interval). Between
		// those scans, only the last known text region is re-read so the worker
		// can refresh tracked text at ~4 fps instead of OCR-ing the whole frame.
		let roi: { x: number; y: number; width: number; height: number } | null = null;
		if (!fullScanDue) {
			roi = computeOcrRoi(video);
			if (!roi) {
				// Text covers most of the frame (or was lost): wait for the next
				// scheduled discovery scan instead of hammering a full OCR pass.
				nextOcrDelayMs = Math.max(80, discoveryInterval - sinceFullScan);
				return;
			}
		}

		const buffer = roi ? getOcrRoiBuffer() : getOcrBuffer();
		if (!buffer) return;

		let usedRoi = false;
		ocrBusy.value = true;
		try {
			const frame = roi
				? drawScaledRegion(video, buffer, roi, OCR_MAX_DIM)
				: drawScaledVideo(video, buffer, OCR_MAX_DIM);
			if (!frame) return;
			usedRoi = Boolean(roi);

			const imgData = buffer.ctx.getImageData(0, 0, frame.width, frame.height);
			enhanceRgbaForOcr(imgData.data, frame.width, frame.height);
			buffer.ctx.putImageData(imgData, 0, 0);

			const { data } = await ocrWorker.recognize(
				buffer.canvas,
				{ rotateAuto: false },
				{ text: true, blocks: true },
			);
			if (!aiTextEnabled.value) return;

			const rawLines: any[] = [];
			for (const block of (data as any)?.blocks || []) {
				for (const para of block.paragraphs || []) {
					for (const line of para.lines || []) rawLines.push(line);
				}
			}

			const lines = filterHighAccuracyOcrLines(rawLines, {
				minConfidence: modelConfig.value.ocrMinConfidence || 58,
				scaleX: frame.scaleX,
				scaleY: frame.scaleY,
				offsetX: roi?.x ?? 0,
				offsetY: roi?.y ?? 0,
			});

			textMissCount = lines.length ? 0 : textMissCount + 1;
			textBoxes = stabilizeOcrLines(textBoxes, lines, textMissCount);
			// If the tracked region stops yielding text, do a full discovery
			// scan on the next tick instead of waiting for boxes to expire.
			if (textMissCount >= 2 || !textBoxes.length) forceFullOcrScan = true;
			detectedTextList.value = textBoxes;
			detectedTextFullText.value = String((data as any)?.text || '')
				.replace(/\s+/g, ' ')
				.trim()
				.slice(0, 600);

			if (!usedRoi) {
				lastFullOcrAtMs = Date.now();
				forceFullOcrScan = false;
			}
		} catch (err) {
			console.warn('[DroidCam AI Text] OCR error:', err);
		} finally {
			ocrBusy.value = false;
			// As soon as text is being tracked, refresh its ROI quickly. Only
			// wait for the discovery interval when nothing is on screen yet.
			nextOcrDelayMs = textBoxes.length
				? OCR_ROI_INTERVAL_MS
				: fullScanInterval;
		}
	}

	function clearOverlayCanvas() {
		const canvas = options.getCanvas();
		if (!canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, canvas.width, canvas.height);
	}

	function drawSmoothOverlay() {
		const video = options.getVideo();
		const canvas = options.getCanvas();
		if (!video || !canvas || !options.isStreamActive() || video.videoWidth === 0) return;

		const bounds = canvas.getBoundingClientRect();
		const cssWidth = Math.max(
			1,
			Math.round(bounds.width || canvas.clientWidth || video.clientWidth || video.videoWidth),
		);
		const cssHeight = Math.max(
			1,
			Math.round(
				bounds.height || canvas.clientHeight || video.clientHeight || video.videoHeight,
			),
		);
		const dpr = Math.min(
			typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
			OVERLAY_DPR_CAP,
		);
		const targetWidth = Math.max(1, Math.round(cssWidth * dpr));
		const targetHeight = Math.max(1, Math.round(cssHeight * dpr));

		if (canvas.width !== targetWidth) canvas.width = targetWidth;
		if (canvas.height !== targetHeight) canvas.height = targetHeight;

		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, cssWidth, cssHeight);

		interpolateTracksForFrame(faceTracks, 0.28);
		interpolateTracksForFrame(objectTracks, 0.28);

		const content = computeContainRect(
			cssWidth,
			cssHeight,
			video.videoWidth,
			video.videoHeight,
		);
		if (!content.width || !content.height) return;

		const scaleX = content.width / video.videoWidth;
		const scaleY = content.height / video.videoHeight;
		const mirrored = options.isMirrored();
		const mapX = (x: number, w: number) =>
			content.x + (mirrored ? video.videoWidth - x - w : x) * scaleX;
		const mapY = (y: number) => content.y + y * scaleY;
		const mapW = (w: number) => Math.max(2, w * scaleX);
		const mapH = (h: number) => Math.max(2, h * scaleY);

		const now = Date.now();
		const allTracks = [
			...(aiFaceEnabled.value ? faceTracks : []),
			...(aiObjectEnabled.value ? objectTracks : []),
		];

		for (const tr of allTracks) {
			const age = now - tr.lastSeenAt;
			const alpha = age > 400 ? Math.max(0.25, 1 - (age - 400) / 300) : 1;
			const drawX = mapX(tr.x, tr.width);
			const drawY = mapY(tr.y);
			const w = mapW(tr.width);
			const h = mapH(tr.height);
			const corner = Math.min(20, Math.max(9, Math.min(w, h) * 0.22));

			ctx.save();
			ctx.globalAlpha = alpha;
			ctx.lineJoin = 'round';
			ctx.lineCap = 'round';

			ctx.strokeStyle = tr.color;
			ctx.lineWidth = 1.5;
			ctx.strokeRect(drawX, drawY, w, h);

			ctx.lineWidth = 3.2;
			ctx.beginPath();
			ctx.moveTo(drawX, drawY + corner);
			ctx.lineTo(drawX, drawY);
			ctx.lineTo(drawX + corner, drawY);
			ctx.moveTo(drawX + w - corner, drawY);
			ctx.lineTo(drawX + w, drawY);
			ctx.lineTo(drawX + w, drawY + corner);
			ctx.moveTo(drawX + w, drawY + h - corner);
			ctx.lineTo(drawX + w, drawY + h);
			ctx.lineTo(drawX + w - corner, drawY + h);
			ctx.moveTo(drawX + corner, drawY + h);
			ctx.lineTo(drawX, drawY + h);
			ctx.lineTo(drawX, drawY + h - corner);
			ctx.stroke();

			ctx.font = 'bold 13px ui-monospace, SFMono-Regular, monospace';
			const maxPillWidth = Math.max(60, cssWidth - 16);
			let badgeText = tr.badgeText;
			let tw = ctx.measureText(badgeText).width + 14;
			if (tw > maxPillWidth) {
				// Keep long name/expression badges fully readable on narrow tiles.
				while (
					badgeText.length > 1 &&
					ctx.measureText(`${badgeText}…`).width + 14 > maxPillWidth
				) {
					badgeText = badgeText.slice(0, -1);
				}
				badgeText = `${badgeText}…`;
				tw = ctx.measureText(badgeText).width + 14;
			}
			// Center the badge over the box and keep it fully visible.
			const pillX = Math.max(
				8,
				Math.min(drawX + w / 2 - tw / 2, cssWidth - tw - 8),
			);
			const pillY = Math.max(0, drawY - 25);
			ctx.fillStyle = tr.color;
			ctx.beginPath();
			ctx.roundRect?.(pillX, pillY, tw, 22, 6);
			if (!ctx.roundRect) ctx.rect(pillX, pillY, tw, 22);
			ctx.fill();
			ctx.fillStyle = '#070b12';
			ctx.fillText(badgeText, pillX + 7, pillY + 15);
			ctx.restore();
		}

		// OCR text overlay boxes (yellow)
		if (aiTextEnabled.value) {
			for (const tx of textBoxes) {
				const drawX = mapX(tx.x, tx.width);
				const drawY = mapY(tx.y);
				const w = mapW(tx.width);
				const h = mapH(tx.height);
				const label = tx.text.length > 46 ? `${tx.text.slice(0, 46)}…` : tx.text;

				ctx.save();
				ctx.strokeStyle = '#facc15';
				ctx.lineWidth = 1.6;
				ctx.strokeRect(drawX, drawY, w, h);

				ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
				const tw = Math.min(cssWidth - 16, ctx.measureText(label).width + 16);
				const pillX = Math.max(0, Math.min(drawX, cssWidth - tw));
				const pillY = Math.max(0, drawY - 22);
				ctx.fillStyle = 'rgba(250, 204, 21, 0.92)';
				ctx.beginPath();
				ctx.roundRect?.(pillX, pillY, tw, 20, 5);
				if (!ctx.roundRect) ctx.rect(pillX, pillY, tw, 20);
				ctx.fill();
				ctx.fillStyle = '#111827';
				ctx.fillText(label, pillX + 6, pillY + 14);
				ctx.restore();
			}
		}

		// Active AI indicator chip on top-right of canvas
		if (aiFaceEnabled.value || aiObjectEnabled.value || aiTextEnabled.value) {
			ctx.save();
			const tags = [
				aiFaceEnabled.value ? 'AI WAJAH' : '',
				aiObjectEnabled.value ? 'AI BENDA' : '',
				aiTextEnabled.value ? 'AI TEKS' : '',
			]
				.filter(Boolean)
				.join(' + ');
			const statusLabel = `${tags} AKTIF`;
			ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
			const sw = ctx.measureText(statusLabel).width + 18;
			const sx = Math.max(12, cssWidth - sw - 12);
			ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
			ctx.beginPath();
			ctx.roundRect?.(sx, 12, sw, 24, 6);
			if (!ctx.roundRect) ctx.rect(sx, 12, sw, 24);
			ctx.fill();
			ctx.strokeStyle = 'rgba(16, 185, 129, 0.7)';
			ctx.lineWidth = 1;
			ctx.stroke();
			ctx.fillStyle = '#34d399';
			ctx.fillText(statusLabel, sx + 9, 28);
			ctx.restore();
		}

		// Canvas absence alert HUD badge when target leaves camera or nothing detected
		if (absenceAlert.value && (aiFaceEnabled.value || aiObjectEnabled.value)) {
			ctx.save();
			const bannerText =
				presenceStatus.value === 'LEFT_CAMERA'
					? `MENINGGALKAN KAMERA (${absentSeconds.value}s)`
					: `TIDAK ADA TARGET TERDETEKSI (${absentSeconds.value}s)`;
			ctx.font = 'bold 13px ui-monospace, SFMono-Regular, monospace';
			const bw = Math.min(cssWidth - 24, ctx.measureText(bannerText).width + 24);
			ctx.fillStyle = 'rgba(220, 38, 38, 0.88)';
			ctx.beginPath();
			ctx.roundRect?.(12, 12, bw, 28, 8);
			if (!ctx.roundRect) ctx.rect(12, 12, bw, 28);
			ctx.fill();
			ctx.fillStyle = '#ffffff';
			ctx.fillText(bannerText, 24, 30);
			ctx.restore();
		}
	}

	function startRenderLoop() {
		if (rafHandle !== null) return;
		const tick = (timestamp: number) => {
			if (!aiFaceEnabled.value && !aiObjectEnabled.value && !aiTextEnabled.value) {
				rafHandle = null;
				lastOverlayRenderAt = 0;
				clearOverlayCanvas();
				return;
			}
			if (timestamp - lastOverlayRenderAt >= 1000 / OVERLAY_MAX_FPS - 0.5) {
				lastOverlayRenderAt = timestamp;
				drawSmoothOverlay();
			}
			rafHandle = requestAnimationFrame(tick);
		};
		rafHandle = requestAnimationFrame(tick);
	}

	async function runFaceInferenceStep() {
		if (!aiFaceEnabled.value || !faceModelsLoaded || !faceapiMod || faceInferenceBusy) return;
		const video = getReadyVideo();
		if (!video) return;
		const buffer = getFaceFrameBuffer();
		if (!buffer) return;

		faceInferenceBusy = true;
		const now = Date.now();
		const labels: string[] = [];
		const useTinyLandmarks = modelConfig.value.faceDetectorEngine === 'tiny_face';
		const hasTrainedProfiles = trainedProfiles.value.length > 0;

		try {
			const frame = drawScaledVideo(video, buffer, INFERENCE_MAX_DIM);
			if (!frame) return;

			let descriptorsReady = false;
			if (hasTrainedProfiles) {
				try {
					await ensureFaceRecognitionNetLoaded();
					descriptorsReady = faceRecognitionLoaded;
				} catch (err) {
					console.warn('[DroidCam AI Face] Gagal memuat face recognition net:', err);
				}
			}

			let task = faceapiMod
				.detectAllFaces(frame.canvas, buildFaceDetectorOptions(faceapiMod))
				.withFaceLandmarks(useTinyLandmarks)
				.withFaceExpressions();
			if (hasTrainedProfiles && descriptorsReady) {
				task = task.withFaceDescriptors();
			}

			const detections = await task;
			const detList = Array.isArray(detections) ? detections : detections ? [detections] : [];
			const rawFaces: RawAiDetectionBox[] = [];
			const summary: DetectedFaceSummary[] = [];

			for (const det of detList) {
				const tightBox = tightenFaceBoundingBox(
					det.detection.box,
					det.landmarks?.positions,
				);
				const direction = estimateHeadDirection(det.landmarks?.positions).direction;
				const descriptor = det.descriptor ? Array.from(det.descriptor) : null;
				const match = descriptor
					? findBestFaceMatch(
							descriptor,
							trainedProfiles.value,
							modelConfig.value.faceThreshold || 0.5,
						)
					: { matched: false, label: 'Unknown', confidencePercent: 0, distance: 1 };
				const exprEntries = Object.entries(det.expressions || {}) as Array<[string, number]>;
				const topExpr = exprEntries.sort((a, b) => b[1] - a[1])[0]?.[0] || '';

				summary.push({
					label: match.label,
					matched: match.matched,
					confidencePercent: match.confidencePercent,
					expression: topExpr,
					direction,
				});
				labels.push(match.matched ? match.label : 'Wajah Terdeteksi');

				rawFaces.push({
					kind: 'face',
					label: match.label,
					badgeText: match.matched
						? `${match.label} (${match.confidencePercent}%)${topExpr ? ` • ${topExpr}` : ''}`
						: `Wajah (${Math.round((det.detection.score || 0.8) * 100)}%)${topExpr ? ` • ${topExpr}` : ''}`,
					matched: match.matched,
					confidencePercent: match.confidencePercent,
					expression: topExpr,
					x: tightBox.x * frame.scaleX,
					y: tightBox.y * frame.scaleY,
					width: tightBox.width * frame.scaleX,
					height: tightBox.height * frame.scaleY,
					color: match.matched ? '#10b981' : '#f59e0b',
				});
			}

			faceTracks = updateSmoothTracks(faceTracks, rawFaces, now, {
				smoothFactor: 0.34,
				graceTtlMs: 650,
			});
			detectedFacesList.value = summary;
			faceDirection.value = summary[0]?.direction ?? null;
		} catch (faceErr) {
			console.warn('[DroidCam AI Face] Inference error:', faceErr);
		} finally {
			latestFaceLabels = labels;
			lastFaceResultAt = Date.now();
			faceInferenceBusy = false;
			refreshPresence();
		}
	}

	async function runObjectInferenceStep() {
		if (!aiObjectEnabled.value || !cocoModel || objectInferenceBusy) return;
		const video = getReadyVideo();
		if (!video) return;
		const buffer = getObjectFrameBuffer();
		if (!buffer) return;

		objectInferenceBusy = true;
		const now = Date.now();
		const labels: string[] = [];

		try {
			const frame = drawScaledVideo(video, buffer, INFERENCE_MAX_DIM);
			if (!frame) return;

			const objThreshold = Math.min(modelConfig.value.cocoScoreThreshold ?? 0.45, 0.5);
			const preds = await cocoModel.detect(frame.canvas, MAX_OBJECT_BOXES, objThreshold);
			const rawObjects: RawAiDetectionBox[] = [];
			const summary: DetectedObjectSummary[] = [];
			const skipPerson =
				aiFaceEnabled.value && modelConfig.value.excludePersonInObjectMode !== false;
			const profiles = trainedObjectProfiles.value;
			const sortedPreds = [...preds].sort(
				(a: any, b: any) => Number(b?.score || 0) - Number(a?.score || 0),
			);
			let customMatchBudget = MAX_CUSTOM_OBJECT_MATCHES;

			for (const p of sortedPreds) {
				if (skipPerson && String(p.class).toLowerCase() === 'person') {
					continue;
				}
				const [bx, by, bw, bh] = p.bbox;
				const nativeBox = {
					x: bx * frame.scaleX,
					y: by * frame.scaleY,
					width: bw * frame.scaleX,
					height: bh * frame.scaleY,
				};
				const score = Math.round((p.score || 0) * 100);
				let displayLabel = formatDetectedObjectLabel(p.class);
				let customMatched = false;

				if (profiles.length > 0 && customMatchBudget > 0) {
					customMatchBudget -= 1;
					const { embedding } = extractCropEmbedding(video, nativeBox);
					const objMatch = findBestObjectMatch(
						embedding,
						p.class,
						profiles,
						modelConfig.value.objectThreshold || 0.78,
					);
					if (objMatch.matched) {
						customMatched = true;
						displayLabel = `${objMatch.label} (${objMatch.confidencePercent}%)`;
					}
				}

				summary.push({
					className: p.class,
					displayLabel,
					customMatched,
					score,
				});
				labels.push(displayLabel);

				rawObjects.push({
					kind: 'object',
					label: p.class,
					badgeText: customMatched ? `${displayLabel} • Benda` : `${displayLabel} ${score}%`,
					matched: customMatched,
					confidencePercent: score,
					x: nativeBox.x,
					y: nativeBox.y,
					width: nativeBox.width,
					height: nativeBox.height,
					color: customMatched ? '#a855f7' : '#06b6d4',
				});
			}

			objectTracks = updateSmoothTracks(objectTracks, rawObjects, now, {
				smoothFactor: 0.34,
				graceTtlMs: 650,
			});
			detectedObjectsList.value = summary;
		} catch (objErr) {
			console.warn('[DroidCam AI Object] Inference error:', objErr);
		} finally {
			latestObjectLabels = labels;
			lastObjectResultAt = Date.now();
			objectInferenceBusy = false;
			refreshPresence();
		}
	}

	function faceIntervalMs() {
		return modelConfig.value.faceDetectorEngine === 'tiny_face'
			? TINY_FACE_INTERVAL_MS
			: SSD_FACE_INTERVAL_MS;
	}

	function scheduleFaceLoop() {
		if (faceLoopTimer !== null || !aiFaceEnabled.value) return;
		const generation = ++faceLoopGeneration;
		const tick = async () => {
			faceLoopTimer = null;
			if (generation !== faceLoopGeneration || !aiFaceEnabled.value) return;
			if (!isHidden()) await runFaceInferenceStep();
			if (generation === faceLoopGeneration && aiFaceEnabled.value) {
				faceLoopTimer = setTimeout(tick, faceIntervalMs());
			}
		};
		faceLoopTimer = setTimeout(tick, 0);
	}

	function scheduleObjectLoop() {
		if (objectLoopTimer !== null || !aiObjectEnabled.value) return;
		const generation = ++objectLoopGeneration;
		const tick = async () => {
			objectLoopTimer = null;
			if (generation !== objectLoopGeneration || !aiObjectEnabled.value) return;
			// Stagger object inference slightly so the face loop gets the first
			// frame after toggling, then both run independently.
			if (!isHidden()) await runObjectInferenceStep();
			if (generation === objectLoopGeneration && aiObjectEnabled.value) {
				objectLoopTimer = setTimeout(tick, OBJECT_INTERVAL_MS);
			}
		};
		objectLoopTimer = setTimeout(tick, 80);
	}

	function scheduleOcrLoop() {
		if (ocrLoopTimer !== null || !aiTextEnabled.value) return;
		const generation = ++ocrLoopGeneration;
		const tick = async () => {
			ocrLoopTimer = null;
			if (generation !== ocrLoopGeneration || !aiTextEnabled.value) return;
			const startedAt = Date.now();
			if (!isHidden()) await runTextDetectionStep();
			const elapsed = Date.now() - startedAt;
			if (generation === ocrLoopGeneration && aiTextEnabled.value) {
				ocrLoopTimer = setTimeout(tick, Math.max(80, nextOcrDelayMs - elapsed));
			}
		};
		ocrLoopTimer = setTimeout(tick, 0);
	}

	function startPresenceTimer() {
		if (presenceTimer !== null) return;
		presenceTimer = setInterval(() => {
			if (aiFaceEnabled.value || aiObjectEnabled.value) refreshPresence();
		}, PRESENCE_TICK_MS);
	}

	function stopPresenceTimer() {
		if (presenceTimer !== null) {
			clearInterval(presenceTimer);
			presenceTimer = null;
		}
	}

	function stopFaceLoop() {
		faceLoopGeneration += 1;
		if (faceLoopTimer !== null) {
			clearTimeout(faceLoopTimer);
			faceLoopTimer = null;
		}
	}

	function stopObjectLoop() {
		objectLoopGeneration += 1;
		if (objectLoopTimer !== null) {
			clearTimeout(objectLoopTimer);
			objectLoopTimer = null;
		}
	}

	function stopOcrLoop() {
		ocrLoopGeneration += 1;
		if (ocrLoopTimer !== null) {
			clearTimeout(ocrLoopTimer);
			ocrLoopTimer = null;
		}
	}

	function syncAiLoops() {
		const anyEnabled = aiFaceEnabled.value || aiObjectEnabled.value || aiTextEnabled.value;
		if (!anyEnabled) {
			stopFaceLoop();
			stopObjectLoop();
			stopOcrLoop();
			stopPresenceTimer();
			resetPresenceTrackingIfIdle();
			return;
		}

		bindVisibilityListener();
		if (!aiMonitoringStartedAtMs) aiMonitoringStartedAtMs = Date.now();
		startRenderLoop();

		if (aiFaceEnabled.value) {
			scheduleFaceLoop();
			startPresenceTimer();
		} else {
			stopFaceLoop();
		}
		if (aiObjectEnabled.value) {
			scheduleObjectLoop();
			startPresenceTimer();
		} else {
			stopObjectLoop();
		}
		if (aiTextEnabled.value) {
			scheduleOcrLoop();
		} else {
			stopOcrLoop();
		}
		if (!aiFaceEnabled.value && !aiObjectEnabled.value) stopPresenceTimer();
	}

	function handleVisibilityChange() {
		if (!isHidden()) syncAiLoops();
	}

	function bindVisibilityListener() {
		if (visibilityListenerBound || typeof document === 'undefined') return;
		document.addEventListener('visibilitychange', handleVisibilityChange);
		visibilityListenerBound = true;
	}

	function unbindVisibilityListener() {
		if (!visibilityListenerBound || typeof document === 'undefined') return;
		document.removeEventListener('visibilitychange', handleVisibilityChange);
		visibilityListenerBound = false;
	}

	async function toggleAiFace() {
		aiFaceEnabled.value = !aiFaceEnabled.value;
		if (aiFaceEnabled.value) {
			try {
				// Load the persisted config first so the correct detector/landmark
				// engine is chosen (prevents loading SSD while TinyFace is selected).
				await loadTrainedFaces();
				await ensureFaceApiLoaded();
				// Preload the descriptor network when faces are already trained so
				// the first live frame does not stall/miss presence.
				if (trainedProfiles.value.length > 0) {
					await ensureFaceRecognitionNetLoaded().catch(() => {});
				}
				syncAiLoops();
			} catch (err: any) {
				aiFaceEnabled.value = false;
				stopFaceLoop();
				latestFaceLabels = [];
				resetPresenceTrackingIfIdle();
				toast.add({ title: 'Gagal memuat model FaceJS', description: err?.message, color: 'red' });
			}
		} else {
			stopFaceLoop();
			faceTracks = [];
			detectedFacesList.value = [];
			faceDirection.value = null;
			latestFaceLabels = [];
			lastFaceResultAt = 0;
			refreshPresence();
			syncAiLoops();
		}
	}

	async function toggleAiObject() {
		aiObjectEnabled.value = !aiObjectEnabled.value;
		if (aiObjectEnabled.value) {
			try {
				await loadTrainedFaces();
				await ensureCocoModelLoaded();
				syncAiLoops();
			} catch (err: any) {
				aiObjectEnabled.value = false;
				stopObjectLoop();
				latestObjectLabels = [];
				resetPresenceTrackingIfIdle();
				toast.add({ title: 'Gagal memuat model COCO-SSD', description: err?.message, color: 'red' });
			}
		} else {
			stopObjectLoop();
			objectTracks = [];
			detectedObjectsList.value = [];
			latestObjectLabels = [];
			lastObjectResultAt = 0;
			refreshPresence();
			syncAiLoops();
		}
	}

	function clearTextDetection() {
		textBoxes = [];
		textMissCount = 0;
		detectedTextList.value = [];
		detectedTextFullText.value = '';
		// Next enable starts with a full-frame discovery scan.
		forceFullOcrScan = true;
		lastFullOcrAtMs = 0;
		nextOcrDelayMs = OCR_ROI_INTERVAL_MS;
	}

	async function toggleAiText() {
		aiTextEnabled.value = !aiTextEnabled.value;
		if (aiTextEnabled.value) {
			try {
				await loadTrainedFaces();
				await ensureOcrWorker();
				syncAiLoops();
			} catch (err: any) {
				aiTextEnabled.value = false;
				stopOcrLoop();
				clearTextDetection();
				toast.add({
					title: 'Gagal memuat model OCR Tesseract',
					description: err?.message,
					color: 'red',
				});
			}
		} else {
			stopOcrLoop();
			clearTextDetection();
			syncAiLoops();
		}
	}

	async function captureAndTrainFromStream(
		label: string,
		roleTag: string,
		pose: FaceHeadDirection = 'depan',
	) {
		if (!label.trim()) {
			toast.add({ title: 'Masukkan nama/label wajah terlebih dahulu', color: 'amber' });
			return false;
		}
		const video = options.getVideo();
		if (!video || !options.isStreamActive()) {
			toast.add({ title: 'Kamera belum aktif', color: 'amber' });
			return false;
		}

		trainingBusy.value = true;
		try {
			const fapi = await ensureFaceApiLoaded();
			await ensureFaceRecognitionNetLoaded();
			const useTinyLandmarks = modelConfig.value.faceDetectorEngine === 'tiny_face';
			const descriptors: number[][] = [];
			// Wait until the head is actually in the requested pose instead of
			// blindly sampling three frames from whatever angle is visible.
			const maxAttempts = 24;
			for (let attempt = 0; attempt < maxAttempts && descriptors.length < 3; attempt++) {
				const det = await fapi
					.detectSingleFace(video, buildFaceDetectorOptions(fapi, 0.35))
					.withFaceLandmarks(useTinyLandmarks)
					.withFaceDescriptor();
				const detectedPose = estimateHeadDirection(det?.landmarks?.positions).direction;
				faceDirection.value = det ? detectedPose : null;
				if (det?.descriptor && detectedPose === pose) {
					descriptors.push(Array.from(det.descriptor));
				}
				await new Promise((r) => setTimeout(r, 140));
			}

			if (!descriptors.length) {
				const poseHint =
					pose === 'depan'
						? 'Hadapkan wajah lurus ke depan kamera'
						: `Putar wajah menghadap ke ${pose}`;
				toast.add({
					title: 'Arah wajah belum sesuai',
					description: `${poseHint} sampai indikator arah berubah, lalu coba lagi.`,
					color: 'amber',
				});
				return false;
			}

			await $fetch('/api/droidcam/faces', {
				method: 'POST',
				body: {
					label: label.trim(),
					roleTag: roleTag.trim() || 'Staf / Umum',
					descriptors,
				},
			});

			const poseLabel =
				pose === 'depan' ? 'depan' : `hadap ${pose}`;
			toast.add({
				title: `Training Wajah "${label}" Berhasil (${poseLabel})`,
				description: `${descriptors.length} sampel 128-D tersimpan. Ulangi untuk sudut lain agar lebih akurat.`,
				color: 'emerald',
			});
			await loadTrainedFaces();
			return true;
		} catch (err: any) {
			toast.add({ title: 'Training gagal', description: err?.message, color: 'red' });
			return false;
		} finally {
			trainingBusy.value = false;
		}
	}

	async function trainFromUploadedFile(label: string, roleTag: string, file: File) {
		if (!label.trim()) {
			toast.add({ title: 'Isi Nama / Label sebelum mengunggah foto', color: 'amber' });
			return false;
		}
		trainingBusy.value = true;
		try {
			const fapi = await ensureFaceApiLoaded();
			await ensureFaceRecognitionNetLoaded();
			const img = await fapi.bufferToImage(file);
			const useTinyLandmarks = modelConfig.value.faceDetectorEngine === 'tiny_face';
			const det = await fapi
				.detectSingleFace(img, buildFaceDetectorOptions(fapi, 0.4))
				.withFaceLandmarks(useTinyLandmarks)
				.withFaceDescriptor();

			if (!det?.descriptor) {
				toast.add({ title: 'Wajah tidak ditemukan di foto tersebut', color: 'amber' });
				return false;
			}

			await $fetch('/api/droidcam/faces', {
				method: 'POST',
				body: {
					label: label.trim(),
					roleTag: roleTag.trim() || 'Staf / Umum',
					descriptors: [Array.from(det.descriptor)],
				},
			});
			toast.add({ title: `Model wajah "${label}" tersimpan`, color: 'emerald' });
			await loadTrainedFaces();
			return true;
		} catch (err: any) {
			toast.add({ title: 'Gagal memproses foto', description: err?.message, color: 'red' });
			return false;
		} finally {
			trainingBusy.value = false;
		}
	}

	async function captureAndTrainObjectFromStream(
		label: string,
		categoryTag: string,
		cocoClassHint = '',
	) {
		if (!label.trim()) {
			toast.add({ title: 'Masukkan nama/label benda terlebih dahulu', color: 'amber' });
			return false;
		}
		const video = options.getVideo();
		if (!video || !options.isStreamActive()) {
			toast.add({ title: 'Kamera belum aktif', color: 'amber' });
			return false;
		}

		trainingBusy.value = true;
		try {
			const model = await ensureCocoModelLoaded();
			const embeddings: number[][] = [];
			let lastThumb = '';
			let detectedCocoHint = cocoClassHint.trim().toLowerCase();

			for (let i = 0; i < 3; i++) {
				const preds = await model.detect(video, 5, 0.45);
				const nonPerson = preds.filter(
					(p: any) => String(p.class).toLowerCase() !== 'person',
				);
				const target = nonPerson[0] || preds[0];
				if (target) {
					const [bx, by, bw, bh] = target.bbox;
					if (!detectedCocoHint && target.class !== 'person') {
						detectedCocoHint = String(target.class).toLowerCase();
					}
					const { embedding, thumbnailDataUrl } = extractCropEmbedding(
						video,
						{ x: bx, y: by, width: bw, height: bh },
						{ includeThumbnail: true },
					);
					embeddings.push(embedding);
					lastThumb = thumbnailDataUrl;
				}
				await new Promise((r) => setTimeout(r, 160));
			}

			if (!embeddings.length) {
				// Fallback to center frame crop so custom non-COCO objects (e.g. alat medis khusus) can still be trained
				const { embedding, thumbnailDataUrl } = extractCropEmbedding(
					video,
					undefined,
					{ includeThumbnail: true },
				);
				embeddings.push(embedding);
				lastThumb = thumbnailDataUrl;
			}

			await $fetch('/api/droidcam/objects', {
				method: 'POST',
				body: {
					label: label.trim(),
					categoryTag: categoryTag.trim() || 'Benda / Peralatan',
					cocoClassHint: detectedCocoHint,
					embeddings,
					thumbnailDataUrl: lastThumb,
				},
			});

			toast.add({
				title: `Training Benda "${label}" Berhasil`,
				description: `${embeddings.length} sampel fitur visual benda disimpan.`,
				color: 'emerald',
			});
			await loadTrainedObjects();
			return true;
		} catch (err: any) {
			toast.add({ title: 'Training benda gagal', description: err?.message, color: 'red' });
			return false;
		} finally {
			trainingBusy.value = false;
		}
	}

	async function trainObjectFromUploadedFile(
		label: string,
		categoryTag: string,
		cocoClassHint: string,
		file: File,
	) {
		if (!label.trim()) {
			toast.add({ title: 'Isi Nama / Label benda sebelum mengunggah foto', color: 'amber' });
			return false;
		}
		trainingBusy.value = true;
		try {
			const img = await loadImageFromFile(file);
			let targetBox: { x: number; y: number; width: number; height: number } | undefined;
			let detectedCocoHint = cocoClassHint.trim().toLowerCase();

			try {
				const model = await ensureCocoModelLoaded();
				const preds = await model.detect(img, 5, 0.4);
				const nonPerson = preds.filter(
					(p: any) => String(p.class).toLowerCase() !== 'person',
				);
				const top = nonPerson[0];
				if (top) {
					targetBox = {
						x: top.bbox[0],
						y: top.bbox[1],
						width: top.bbox[2],
						height: top.bbox[3],
					};
					if (!detectedCocoHint) detectedCocoHint = String(top.class).toLowerCase();
				}
			} catch {
				// Use whole image crop if COCO doesn't pre-classify custom equipment
			}

			const { embedding, thumbnailDataUrl } = extractCropEmbedding(img, targetBox, {
				includeThumbnail: true,
			});
			await $fetch('/api/droidcam/objects', {
				method: 'POST',
				body: {
					label: label.trim(),
					categoryTag: categoryTag.trim() || 'Benda / Peralatan',
					cocoClassHint: detectedCocoHint,
					embeddings: [embedding],
					thumbnailDataUrl,
				},
			});

			toast.add({ title: `Model benda "${label}" tersimpan`, color: 'emerald' });
			await loadTrainedObjects();
			return true;
		} catch (err: any) {
			toast.add({ title: 'Gagal memproses foto benda', description: err?.message, color: 'red' });
			return false;
		} finally {
			trainingBusy.value = false;
		}
	}

	async function deleteTrainedFace(id: string) {
		await $fetch(`/api/droidcam/faces/${id}`, { method: 'DELETE' });
		await loadTrainedFaces();
	}

	async function deleteTrainedObject(id: string) {
		await $fetch(`/api/droidcam/objects/${id}`, { method: 'DELETE' });
		await loadTrainedObjects();
	}

	function stopAiLoop() {
		stopFaceLoop();
		stopObjectLoop();
		stopOcrLoop();
		stopPresenceTimer();
		unbindVisibilityListener();

		if (rafHandle !== null) cancelAnimationFrame(rafHandle);
		rafHandle = null;
		lastOverlayRenderAt = 0;
		clearOverlayCanvas();

		if (ocrWorker) {
			ocrWorker.terminate().catch(() => {});
			ocrWorker = null;
			loadedOcrLangs = '';
		}
		ocrBusy.value = false;
		resetPresenceTrackingIfIdle();
	}

	return {
		aiFaceEnabled,
		aiObjectEnabled,
		aiTextEnabled,
		loadingFaceModel,
		loadingObjectModel,
		loadingTextModel,
		textModelProgress,
		textModelStatus,
		ocrBusy,
		trainingBusy,
		trainedProfiles,
		trainedObjectProfiles,
		detectedFacesList,
		faceDirection,
		detectedObjectsList,
		detectedTextList,
		detectedTextFullText,
		modelConfig,
		presenceStatus,
		absenceAlert,
		absenceMessage,
		absentSeconds,
		lastSeenSummary,
		loadTrainedFaces,
		loadTrainedObjects,
		toggleAiFace,
		toggleAiObject,
		toggleAiText,
		captureAndTrainFromStream,
		trainFromUploadedFile,
		captureAndTrainObjectFromStream,
		trainObjectFromUploadedFile,
		deleteTrainedFace,
		deleteTrainedObject,
		stopAiLoop,
	};
}
