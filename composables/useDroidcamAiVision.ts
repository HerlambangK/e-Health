import {
	findBestFaceMatch,
	formatDetectedObjectLabel,
} from '~/utils/face-recognition';

export interface DetectedFaceSummary {
	label: string;
	matched: boolean;
	confidencePercent: number;
	expression?: string;
}

export interface DetectedObjectSummary {
	className: string;
	displayLabel: string;
	score: number;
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
	const loadingFaceModel = ref(false);
	const loadingObjectModel = ref(false);
	const trainingBusy = ref(false);
	const trainedProfiles = ref<any[]>([]);
	const detectedFacesList = ref<DetectedFaceSummary[]>([]);
	const detectedObjectsList = ref<DetectedObjectSummary[]>([]);

	let faceapiMod: any = null;
	let faceModelsLoaded = false;
	let cocoModel: any = null;
	let aiRafTimer: ReturnType<typeof setTimeout> | null = null;

	async function loadTrainedFaces() {
		try {
			const res: any = await $fetch('/api/droidcam/faces');
			trainedProfiles.value = res?.data?.profiles || [];
		} catch {
			trainedProfiles.value = [];
		}
	}

	async function ensureFaceApiLoaded() {
		if (faceModelsLoaded && faceapiMod) return faceapiMod;
		loadingFaceModel.value = true;
		try {
			faceapiMod = await import('@vladmandic/face-api');
			const modelUrl = '/models/face-api';
			await Promise.all([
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
		if (cocoModel) return cocoModel;
		loadingObjectModel.value = true;
		try {
			await import('@tensorflow/tfjs');
			const cocoSsd = await import('@tensorflow-models/coco-ssd');
			cocoModel = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
			return cocoModel;
		} finally {
			loadingObjectModel.value = false;
		}
	}

	function clearOverlayCanvasIfIdle() {
		const canvas = options.getCanvas();
		if (!aiFaceEnabled.value && !aiObjectEnabled.value && canvas) {
			const ctx = canvas.getContext('2d');
			ctx?.clearRect(0, 0, canvas.width, canvas.height);
		}
	}

	async function runAiDetectionFrame() {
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

		const mirrored = options.isMirrored();
		const mapX = (x: number, w: number) => (mirrored ? canvas.width - x - w : x);

		if (aiFaceEnabled.value && faceModelsLoaded && faceapiMod) {
			try {
				const detections = await faceapiMod
					.detectAllFaces(
						video,
						new faceapiMod.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 }),
					)
					.withFaceLandmarks(true)
					.withFaceExpressions()
					.withFaceDescriptors();

				const facesSummary: DetectedFaceSummary[] = [];
				for (const det of detections) {
					const box = det.detection.box;
					const match = findBestFaceMatch(Array.from(det.descriptor), trainedProfiles.value);
					const exprEntries = Object.entries(det.expressions || {}) as Array<[string, number]>;
					const topExpr = exprEntries.sort((a, b) => b[1] - a[1])[0]?.[0] || '';

					facesSummary.push({
						label: match.label,
						matched: match.matched,
						confidencePercent: match.confidencePercent,
						expression: topExpr,
					});

					const drawX = mapX(box.x, box.width);
					ctx.strokeStyle = match.matched ? '#10b981' : '#f59e0b';
					ctx.lineWidth = 3;
					ctx.strokeRect(drawX, box.y, box.width, box.height);

					const textLabel = match.matched
						? `${match.label} (${match.confidencePercent}%) ${topExpr ? `[${topExpr}]` : ''}`
						: `Unknown Face ${topExpr ? `[${topExpr}]` : ''}`;
					ctx.font = 'bold 14px monospace';
					const tw = ctx.measureText(textLabel).width + 12;
					ctx.fillStyle = match.matched ? 'rgba(16,185,129,0.92)' : 'rgba(245,158,11,0.92)';
					ctx.fillRect(drawX, Math.max(0, box.y - 24), tw, 22);
					ctx.fillStyle = '#070b12';
					ctx.fillText(textLabel, drawX + 6, Math.max(16, box.y - 8));
				}
				detectedFacesList.value = facesSummary;
			} catch {
				// Ignore transient frame error
			}
		}

		if (aiObjectEnabled.value && cocoModel) {
			try {
				const preds = await cocoModel.detect(video, 12, 0.45);
				const objSummary: DetectedObjectSummary[] = [];
				for (const p of preds) {
					const [bx, by, bw, bh] = p.bbox;
					const score = Math.round((p.score || 0) * 100);
					const displayLabel = formatDetectedObjectLabel(p.class);
					objSummary.push({ className: p.class, displayLabel, score });

					const drawX = mapX(bx, bw);
					ctx.strokeStyle = '#06b6d4';
					ctx.lineWidth = 2.5;
					ctx.strokeRect(drawX, by, bw, bh);

					const tag = `${displayLabel} ${score}%`;
					ctx.font = 'bold 13px sans-serif';
					const tw = ctx.measureText(tag).width + 10;
					ctx.fillStyle = 'rgba(6,182,212,0.9)';
					ctx.fillRect(drawX, Math.max(0, by - 22), tw, 20);
					ctx.fillStyle = '#070b12';
					ctx.fillText(tag, drawX + 5, Math.max(14, by - 7));
				}
				detectedObjectsList.value = objSummary;
			} catch {
				// Ignore transient frame error
			}
		}
	}

	function scheduleAiLoop() {
		if (aiRafTimer) clearTimeout(aiRafTimer);
		if (!aiFaceEnabled.value && !aiObjectEnabled.value) return;
		const run = async () => {
			await runAiDetectionFrame();
			if (aiFaceEnabled.value || aiObjectEnabled.value) {
				aiRafTimer = setTimeout(run, 180);
			}
		};
		aiRafTimer = setTimeout(run, 100);
	}

	async function toggleAiFace() {
		aiFaceEnabled.value = !aiFaceEnabled.value;
		if (aiFaceEnabled.value) {
			try {
				await ensureFaceApiLoaded();
				scheduleAiLoop();
			} catch (err: any) {
				aiFaceEnabled.value = false;
				toast.add({ title: 'Gagal memuat model FaceJS', description: err?.message, color: 'red' });
			}
		} else {
			detectedFacesList.value = [];
			clearOverlayCanvasIfIdle();
		}
	}

	async function toggleAiObject() {
		aiObjectEnabled.value = !aiObjectEnabled.value;
		if (aiObjectEnabled.value) {
			try {
				await ensureCocoModelLoaded();
				scheduleAiLoop();
			} catch (err: any) {
				aiObjectEnabled.value = false;
				toast.add({ title: 'Gagal memuat model COCO-SSD', description: err?.message, color: 'red' });
			}
		} else {
			detectedObjectsList.value = [];
			clearOverlayCanvasIfIdle();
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
					.detectSingleFace(
						video,
						new fapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 }),
					)
					.withFaceLandmarks(true)
					.withFaceDescriptor();
				if (det?.descriptor) {
					descriptors.push(Array.from(det.descriptor));
				}
				await new Promise((r) => setTimeout(r, 180));
			}

			if (!descriptors.length) {
				toast.add({
					title: 'Wajah tidak terdeteksi di frame kamera',
					description: 'Hadapkan wajah ke kamera dengan pencahayaan cukup lalu coba lagi.',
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
				title: `Model Wajah "${label}" Berhasil Dilatih`,
				description: `${descriptors.length} sampel embedding 128-D tersimpan.`,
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
			toast.add({ title: 'Isi Nama / Label sebelum memilih foto', color: 'amber' });
			return false;
		}
		trainingBusy.value = true;
		try {
			const fapi = await ensureFaceApiLoaded();
			const img = await fapi.bufferToImage(file);
			const det = await fapi
				.detectSingleFace(img, new fapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.35 }))
				.withFaceLandmarks(true)
				.withFaceDescriptor();

			if (!det?.descriptor) {
				toast.add({ title: 'Tidak ditemukan wajah pada foto tersebut', color: 'amber' });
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

	async function deleteTrainedFace(id: string) {
		await $fetch(`/api/droidcam/faces/${id}`, { method: 'DELETE' });
		await loadTrainedFaces();
	}

	function stopAiLoop() {
		if (aiRafTimer) clearTimeout(aiRafTimer);
		aiRafTimer = null;
	}

	return {
		aiFaceEnabled,
		aiObjectEnabled,
		loadingFaceModel,
		loadingObjectModel,
		trainingBusy,
		trainedProfiles,
		detectedFacesList,
		detectedObjectsList,
		loadTrainedFaces,
		toggleAiFace,
		toggleAiObject,
		captureAndTrainFromStream,
		trainFromUploadedFile,
		deleteTrainedFace,
		stopAiLoop,
	};
}
