import {
	interpolateTracksForFrame,
	updateSmoothTracks,
	type RawAiDetectionBox,
	type SmoothedAiTrack,
} from '~/utils/ai-tracker';
import {
	computeObjectGridEmbeddingFromRgba,
	findBestFaceMatch,
	findBestObjectMatch,
	formatDetectedObjectLabel,
	tightenFaceBoundingBox,
} from '~/utils/face-recognition';
import {
	enhanceRgbaForOcr,
	filterHighAccuracyOcrLines,
	stabilizeOcrLines,
	type DetectedTextSummary,
} from '~/utils/ocr-preprocess';

export interface DetectedFaceSummary {
	label: string;
	matched: boolean;
	confidencePercent: number;
	expression?: string;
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

function extractCropEmbedding(
	source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
	box?: { x: number; y: number; width: number; height: number },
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

	const cropCanvas = document.createElement('canvas');
	cropCanvas.width = 48;
	cropCanvas.height = 48;
	const ctx = cropCanvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) return { embedding: new Array(64).fill(0), thumbnailDataUrl: '' };

	ctx.drawImage(source, sx, sy, sw, sh, 0, 0, 48, 48);
	const imgData = ctx.getImageData(0, 0, 48, 48);
	const embedding = computeObjectGridEmbeddingFromRgba(imgData.data, 48, 48);
	const thumbnailDataUrl = cropCanvas.toDataURL('image/jpeg', 0.75);
	return { embedding, thumbnailDataUrl };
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
	let cocoModel: any = null;
	let loadedCocoBase: string | null = null;
	let ocrWorker: any = null;
	let loadedOcrLangs = '';
	let textBoxes: DetectedTextSummary[] = [];
	let textMissCount = 0;
	let lastOcrRunAtMs = 0;

	let faceTracks: SmoothedAiTrack[] = [];
	let objectTracks: SmoothedAiTrack[] = [];
	let inferenceTimer: ReturnType<typeof setTimeout> | null = null;
	let rafHandle: number | null = null;
	let inferenceBusy = false;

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

	async function ensureFaceApiLoaded() {
		if (faceModelsLoaded && faceapiMod) return faceapiMod;
		loadingFaceModel.value = true;
		try {
			faceapiMod = await import('@vladmandic/face-api');
			const tf = faceapiMod.tf;
			if (tf?.ready) await tf.ready();
			const modelUrl = '/models/face-api';
			await Promise.all([
				faceapiMod.nets.ssdMobilenetv1.loadFromUri(modelUrl),
				faceapiMod.nets.faceLandmark68Net.loadFromUri(modelUrl),
				faceapiMod.nets.tinyFaceDetector.loadFromUri(modelUrl),
				faceapiMod.nets.faceLandmark68TinyNet.loadFromUri(modelUrl),
				faceapiMod.nets.faceRecognitionNet.loadFromUri(modelUrl),
				faceapiMod.nets.faceExpressionNet.loadFromUri(modelUrl),
			]);
			faceModelsLoaded = true;
			return faceapiMod;
		} finally {
			loadingFaceModel.value = false;
		}
	}

	async function ensureCocoModelLoaded() {
		const desiredBase = modelConfig.value.cocoModelBase || 'mobilenet_v2';
		if (cocoModel && loadedCocoBase === desiredBase) return cocoModel;
		loadingObjectModel.value = true;
		try {
			const tf = await import('@tensorflow/tfjs');
			if (tf?.ready) await tf.ready();
			const cocoSsd = await import('@tensorflow-models/coco-ssd');
			cocoModel = await cocoSsd.load({ base: desiredBase });
			loadedCocoBase = desiredBase;
			return cocoModel;
		} finally {
			loadingObjectModel.value = false;
		}
	}

	async function ensureOcrWorker() {
		const langs = (modelConfig.value.ocrLanguages || 'eng+ind').trim() || 'eng+ind';
		if (ocrWorker && loadedOcrLangs === langs) return ocrWorker;
		loadingTextModel.value = true;
		textModelProgress.value = 0;
		textModelStatus.value = 'Memuat model OCR...';
		try {
			if (ocrWorker) {
				await ocrWorker.terminate().catch(() => {});
				ocrWorker = null;
			}
			const tesseract = await import('tesseract.js');
			ocrWorker = await tesseract.createWorker(langs, undefined, {
				logger: (m: any) => {
					if (typeof m?.progress === 'number') {
						textModelProgress.value = Math.round(m.progress * 100);
					}
					if (m?.status) textModelStatus.value = String(m.status);
				},
			});
			loadedOcrLangs = langs;
			return ocrWorker;
		} finally {
			loadingTextModel.value = false;
		}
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

	async function runTextDetectionStep(video: HTMLVideoElement, now: number) {
		if (!aiTextEnabled.value || ocrBusy.value || !ocrWorker) return;
		const interval = modelConfig.value.ocrIntervalMs || 1200;
		if (now - lastOcrRunAtMs < interval) return;
		lastOcrRunAtMs = now;
		ocrBusy.value = true;

		try {
			// Downscale large frames to keep OCR fast while retaining readable text.
			const maxWidth = 960;
			const scale = Math.min(1, maxWidth / video.videoWidth);
			const w = Math.max(16, Math.round(video.videoWidth * scale));
			const h = Math.max(16, Math.round(video.videoHeight * scale));

			const ocrCanvas = document.createElement('canvas');
			ocrCanvas.width = w;
			ocrCanvas.height = h;
			const ctx = ocrCanvas.getContext('2d', { willReadFrequently: true });
			if (!ctx) return;

			ctx.drawImage(video, 0, 0, w, h);
			const imgData = ctx.getImageData(0, 0, w, h);
			enhanceRgbaForOcr(imgData.data, w, h);
			ctx.putImageData(imgData, 0, 0);

			const { data } = await ocrWorker.recognize(ocrCanvas, {}, { text: true, blocks: true });
			if (!aiTextEnabled.value) return;
			const rawLines: any[] = [];
			for (const block of (data as any)?.blocks || []) {
				for (const para of block.paragraphs || []) {
					for (const line of para.lines || []) rawLines.push(line);
				}
			}

			const lines = filterHighAccuracyOcrLines(rawLines, {
				minConfidence: modelConfig.value.ocrMinConfidence || 58,
				scaleX: video.videoWidth / w,
				scaleY: video.videoHeight / h,
			});

			textMissCount = lines.length ? 0 : textMissCount + 1;
			textBoxes = stabilizeOcrLines(textBoxes, lines, textMissCount);
			detectedTextList.value = textBoxes;
			detectedTextFullText.value = String((data as any)?.text || '')
				.replace(/\s+/g, ' ')
				.trim()
				.slice(0, 600);
		} catch (err) {
			console.warn('[DroidCam AI Text] OCR error:', err);
		} finally {
			ocrBusy.value = false;
		}
	}

	function drawSmoothOverlay() {
		const video = options.getVideo();
		const canvas = options.getCanvas();
		if (!video || !canvas || !options.isStreamActive() || video.videoWidth === 0) return;

		if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
			canvas.width = video.videoWidth;
			canvas.height = video.videoHeight;
		}
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		ctx.clearRect(0, 0, canvas.width, canvas.height);

		interpolateTracksForFrame(faceTracks, 0.28);
		interpolateTracksForFrame(objectTracks, 0.28);

		const mirrored = options.isMirrored();
		const mapX = (x: number, w: number) => (mirrored ? canvas.width - x - w : x);
		const now = Date.now();

		const allTracks = [
			...(aiFaceEnabled.value ? faceTracks : []),
			...(aiObjectEnabled.value ? objectTracks : []),
		];

		for (const tr of allTracks) {
			const age = now - tr.lastSeenAt;
			const alpha = age > 400 ? Math.max(0.25, 1 - (age - 400) / 300) : 1;
			const drawX = mapX(tr.x, tr.width);
			const drawY = tr.y;
			const w = tr.width;
			const h = tr.height;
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

			// Center target reticle dot for precision confirmation
			ctx.fillStyle = tr.color;
			ctx.beginPath();
			ctx.arc(drawX + w / 2, drawY + h / 2, 2.2, 0, Math.PI * 2);
			ctx.fill();

			ctx.font = 'bold 13px ui-monospace, SFMono-Regular, monospace';
			const tw = ctx.measureText(tr.badgeText).width + 14;
			const pillY = Math.max(0, drawY - 25);
			ctx.fillStyle = tr.color;
			ctx.beginPath();
			ctx.roundRect?.(drawX, pillY, tw, 22, 6);
			if (!ctx.roundRect) ctx.rect(drawX, pillY, tw, 22);
			ctx.fill();
			ctx.fillStyle = '#070b12';
			ctx.fillText(tr.badgeText, drawX + 7, pillY + 15);
			ctx.restore();
		}

		// OCR text overlay boxes (yellow)
		if (aiTextEnabled.value) {
			for (const tx of textBoxes) {
				const drawX = mapX(tx.x, tx.width);
				const drawY = tx.y;
				const w = tx.width;
				const h = tx.height;
				const label = tx.text.length > 46 ? `${tx.text.slice(0, 46)}…` : tx.text;

				ctx.save();
				ctx.strokeStyle = '#facc15';
				ctx.lineWidth = 1.6;
				ctx.strokeRect(drawX, drawY, w, h);

				ctx.font = 'bold 12px ui-monospace, SFMono-Regular, monospace';
				const tw = Math.min(canvas.width - 16, ctx.measureText(label).width + 16);
				const pillX = Math.max(0, Math.min(drawX, canvas.width - tw));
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
			const sx = Math.max(12, canvas.width - sw - 12);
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
			const bw = Math.min(canvas.width - 24, ctx.measureText(bannerText).width + 24);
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
		const tick = () => {
			if (!aiFaceEnabled.value && !aiObjectEnabled.value && !aiTextEnabled.value) {
				rafHandle = null;
				const canvas = options.getCanvas();
				canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
				return;
			}
			drawSmoothOverlay();
			rafHandle = requestAnimationFrame(tick);
		};
		rafHandle = requestAnimationFrame(tick);
	}

	async function runInferenceStep() {
		if (inferenceBusy) return;
		const video = options.getVideo();
		if (
			!video ||
			!options.isStreamActive() ||
			video.readyState < 2 ||
			video.videoWidth === 0 ||
			video.videoHeight === 0
		) {
			return;
		}

		inferenceBusy = true;
		const now = Date.now();
		const activeLabelsForPresence: string[] = [];

		try {
			if (aiFaceEnabled.value && faceModelsLoaded && faceapiMod) {
				try {
					const useTinyLandmarks = modelConfig.value.faceDetectorEngine === 'tiny_face';
					const detections = await faceapiMod
						.detectAllFaces(video, buildFaceDetectorOptions(faceapiMod))
						.withFaceLandmarks(useTinyLandmarks)
						.withFaceExpressions()
						.withFaceDescriptors();

					const detList = Array.isArray(detections) ? detections : detections ? [detections] : [];
					const rawFaces: RawAiDetectionBox[] = [];
					const summary: DetectedFaceSummary[] = [];

					for (const det of detList) {
						const tightBox = tightenFaceBoundingBox(
							det.detection.box,
							det.landmarks?.positions,
						);
						const match = findBestFaceMatch(
							Array.from(det.descriptor),
							trainedProfiles.value,
							modelConfig.value.faceThreshold || 0.5,
						);
						const exprEntries = Object.entries(det.expressions || {}) as Array<[string, number]>;
						const topExpr = exprEntries.sort((a, b) => b[1] - a[1])[0]?.[0] || '';

						summary.push({
							label: match.label,
							matched: match.matched,
							confidencePercent: match.confidencePercent,
							expression: topExpr,
						});
						activeLabelsForPresence.push(match.matched ? match.label : 'Wajah Terdeteksi');

						rawFaces.push({
							kind: 'face',
							label: match.label,
							badgeText: match.matched
								? `${match.label} (${match.confidencePercent}%)${topExpr ? ` • ${topExpr}` : ''}`
								: `Wajah (${Math.round((det.detection.score || 0.8) * 100)}%)${topExpr ? ` • ${topExpr}` : ''}`,
							matched: match.matched,
							confidencePercent: match.confidencePercent,
							expression: topExpr,
							x: tightBox.x,
							y: tightBox.y,
							width: tightBox.width,
							height: tightBox.height,
							color: match.matched ? '#10b981' : '#f59e0b',
						});
					}

					faceTracks = updateSmoothTracks(faceTracks, rawFaces, now, {
						smoothFactor: 0.34,
						graceTtlMs: 650,
					});
					detectedFacesList.value = summary;
				} catch (faceErr) {
					console.warn('[DroidCam AI Face] Inference error:', faceErr);
				}
			} else {
				faceTracks = [];
			}

			if (aiObjectEnabled.value && cocoModel) {
				try {
					const objThreshold = Math.min(modelConfig.value.cocoScoreThreshold ?? 0.45, 0.5);
					const preds = await cocoModel.detect(video, 12, objThreshold);
					const rawObjects: RawAiDetectionBox[] = [];
					const summary: DetectedObjectSummary[] = [];
					const skipPerson =
						aiFaceEnabled.value && modelConfig.value.excludePersonInObjectMode !== false;

					for (const p of preds) {
						if (skipPerson && String(p.class).toLowerCase() === 'person') {
							continue;
						}
						const [bx, by, bw, bh] = p.bbox;
						const score = Math.round((p.score || 0) * 100);
						let displayLabel = formatDetectedObjectLabel(p.class);
						let customMatched = false;

						if (trainedObjectProfiles.value.length > 0) {
							const { embedding } = extractCropEmbedding(video, {
								x: bx,
								y: by,
								width: bw,
								height: bh,
							});
							const objMatch = findBestObjectMatch(
								embedding,
								p.class,
								trainedObjectProfiles.value,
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
						activeLabelsForPresence.push(displayLabel);

						rawObjects.push({
							kind: 'object',
							label: p.class,
							badgeText: customMatched ? `${displayLabel} • Benda` : `${displayLabel} ${score}%`,
							matched: customMatched,
							confidencePercent: score,
							x: bx,
							y: by,
							width: bw,
							height: bh,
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
				}
			} else {
				objectTracks = [];
			}

			// OCR runs less frequently than the bounding-box loop so it never blocks face/object inference.
			if (aiTextEnabled.value) {
				void runTextDetectionStep(video, now);
			}

			updatePresenceState(now, activeLabelsForPresence);
		} finally {
			inferenceBusy = false;
		}
	}

	function scheduleInferenceLoop() {
		if (inferenceTimer) clearTimeout(inferenceTimer);
		if (!aiFaceEnabled.value && !aiObjectEnabled.value && !aiTextEnabled.value) {
			resetPresenceTrackingIfIdle();
			return;
		}
		if (!aiMonitoringStartedAtMs) aiMonitoringStartedAtMs = Date.now();
		startRenderLoop();
		const loop = async () => {
			await runInferenceStep();
			if (aiFaceEnabled.value || aiObjectEnabled.value || aiTextEnabled.value) {
				inferenceTimer = setTimeout(loop, 140);
			}
		};
		inferenceTimer = setTimeout(loop, 80);
	}

	async function toggleAiFace() {
		aiFaceEnabled.value = !aiFaceEnabled.value;
		if (aiFaceEnabled.value) {
			try {
				await Promise.all([ensureFaceApiLoaded(), loadTrainedFaces()]);
				scheduleInferenceLoop();
			} catch (err: any) {
				aiFaceEnabled.value = false;
				resetPresenceTrackingIfIdle();
				toast.add({ title: 'Gagal memuat model FaceJS', description: err?.message, color: 'red' });
			}
		} else {
			faceTracks = [];
			detectedFacesList.value = [];
			resetPresenceTrackingIfIdle();
		}
	}

	async function toggleAiObject() {
		aiObjectEnabled.value = !aiObjectEnabled.value;
		if (aiObjectEnabled.value) {
			try {
				await Promise.all([loadTrainedFaces(), ensureCocoModelLoaded()]);
				scheduleInferenceLoop();
			} catch (err: any) {
				aiObjectEnabled.value = false;
				resetPresenceTrackingIfIdle();
				toast.add({ title: 'Gagal memuat model COCO-SSD', description: err?.message, color: 'red' });
			}
		} else {
			objectTracks = [];
			detectedObjectsList.value = [];
			resetPresenceTrackingIfIdle();
		}
	}

	function clearTextDetection() {
		textBoxes = [];
		textMissCount = 0;
		lastOcrRunAtMs = 0;
		detectedTextList.value = [];
		detectedTextFullText.value = '';
	}

	async function toggleAiText() {
		aiTextEnabled.value = !aiTextEnabled.value;
		if (aiTextEnabled.value) {
			try {
				await ensureOcrWorker();
				scheduleInferenceLoop();
			} catch (err: any) {
				aiTextEnabled.value = false;
				clearTextDetection();
				toast.add({
					title: 'Gagal memuat model OCR Tesseract',
					description: err?.message,
					color: 'red',
				});
			}
		} else {
			clearTextDetection();
			if (!aiFaceEnabled.value && !aiObjectEnabled.value) {
				const canvas = options.getCanvas();
				canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
			}
		}
	}

	async function captureAndTrainFromStream(label: string, roleTag: string) {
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
			const descriptors: number[][] = [];
			for (let i = 0; i < 3; i++) {
				const det = await fapi
					.detectSingleFace(video, buildFaceDetectorOptions(fapi, 0.45))
					.withFaceLandmarks(false)
					.withFaceDescriptor();
				if (det?.descriptor) {
					descriptors.push(Array.from(det.descriptor));
				}
				await new Promise((r) => setTimeout(r, 160));
			}

			if (!descriptors.length) {
				toast.add({
					title: 'Wajah tidak terdeteksi jelas di kamera',
					description: 'Hadapkan wajah ke kamera lalu coba lagi.',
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

			toast.add({
				title: `Training Wajah "${label}" Berhasil`,
				description: `${descriptors.length} sampel embedding 128-D (SSD MobileNetV1) disimpan.`,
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
			const img = await fapi.bufferToImage(file);
			const det = await fapi
				.detectSingleFace(img, new fapi.SsdMobilenetv1Options({ minConfidence: 0.4 }))
				.withFaceLandmarks(false)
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
					const { embedding, thumbnailDataUrl } = extractCropEmbedding(video, {
						x: bx,
						y: by,
						width: bw,
						height: bh,
					});
					embeddings.push(embedding);
					lastThumb = thumbnailDataUrl;
				}
				await new Promise((r) => setTimeout(r, 160));
			}

			if (!embeddings.length) {
				// Fallback to center frame crop so custom non-COCO objects (e.g. alat medis khusus) can still be trained
				const { embedding, thumbnailDataUrl } = extractCropEmbedding(video);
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
			const fapi = await ensureFaceApiLoaded();
			const img: HTMLImageElement = await fapi.bufferToImage(file);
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

			const { embedding, thumbnailDataUrl } = extractCropEmbedding(img, targetBox);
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
		if (inferenceTimer) clearTimeout(inferenceTimer);
		inferenceTimer = null;
		if (rafHandle !== null) cancelAnimationFrame(rafHandle);
		rafHandle = null;
		if (ocrWorker) {
			ocrWorker.terminate().catch(() => {});
			ocrWorker = null;
			loadedOcrLangs = '';
		}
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
