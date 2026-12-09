<template>
	<div class="min-h-screen bg-[#070b12] text-slate-100 p-4 sm:p-6">
		<div class="max-w-7xl mx-auto space-y-5">
			<!-- Header -->
			<header class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
				<div class="flex items-center gap-3">
					<div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20">
						<UIcon name="i-heroicons-computer-desktop" class="w-6 h-6" />
					</div>
					<div>
						<h1 class="text-lg sm:text-xl font-bold tracking-tight text-white">
							DroidCam Studio — Viewer Monitor &amp; AI Vision
						</h1>
						<p class="text-xs text-slate-400">
							Masukkan kode 6-digit yang tampil pada kamera (<code class="text-emerald-400">/cam</code>).
							• Socket: <span :class="socketConnected ? 'text-emerald-400' : 'text-amber-400'">{{ socketConnected ? 'Aktif' : 'Menghubungkan...' }}</span>
						</p>
					</div>
				</div>

				<div class="flex flex-wrap items-center gap-2.5">
					<span
						class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border"
						:class="statusPillClass"
					>
						<span class="w-2 h-2 rounded-full" :class="statusDotClass" />
						{{ statusText }}
					</span>
				</div>
			</header>

			<!-- Main Stage + Sidebar -->
			<div class="grid grid-cols-1 lg:grid-cols-4 gap-5">
				<!-- Video Monitor & AI Controls (3 Cols) -->
				<div class="lg:col-span-3 space-y-3">
					<!-- Live Stage with AI Overlay Canvas -->
					<div
						ref="stageContainerRef"
						class="relative rounded-2xl overflow-hidden bg-black border border-slate-800 aspect-video flex items-center justify-center shadow-2xl"
					>
						<video
							ref="remoteVideoRef"
							autoplay
							playsinline
							:muted="isMuted"
							class="w-full h-full object-contain transition-transform duration-200"
							:class="isMirrored ? '-scale-x-100' : ''"
						/>

						<!-- Transparent AI Bounding Box Canvas Overlay -->
						<canvas
							v-show="hasRemoteStream && (aiFaceEnabled || aiObjectEnabled)"
							ref="overlayCanvasRef"
							class="absolute inset-0 w-full h-full object-contain pointer-events-none"
						/>

						<!-- Waiting Overlay -->
						<div
							v-if="!hasRemoteStream"
							class="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-[#080d17]/90 space-y-3"
						>
							<div class="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
								<UIcon name="i-heroicons-video-camera" class="w-8 h-8" />
							</div>
							<p v-if="!isJoined" class="text-sm font-semibold text-white">
								Masukkan Kode Kamera dari Halaman <code class="text-emerald-400">/cam</code> di Panel Kanan
							</p>
							<p v-else class="text-sm font-semibold text-white">
								Menunggu Stream Video dari Kamera <span class="font-mono text-emerald-400">{{ roomIdInput }}</span>...
							</p>
							<p class="text-xs text-slate-400 max-w-md">
								Pastikan kamera di halaman <code class="text-slate-200">/cam</code> sudah aktif dan menggunakan kode room yang sama.
							</p>
						</div>

						<!-- Live Telemetry Overlay -->
						<div
							v-if="hasRemoteStream"
							class="absolute top-3 left-3 px-3.5 py-1.5 rounded-xl bg-black/75 backdrop-blur-md border border-white/10 text-[11px] font-mono flex flex-wrap items-center gap-3 shadow-lg"
						>
							<span class="text-emerald-400 font-bold">{{ telemetry.resolution }}</span>
							<span>{{ telemetry.fps }} FPS</span>
							<span>{{ telemetry.bitrateLabel }}</span>
							<span>RTT {{ telemetry.rttMs }} ms</span>
							<span class="text-cyan-300">{{ telemetry.routeType }}</span>
							<span v-if="telemetry.codec" class="text-indigo-300">{{ telemetry.codec }}</span>
						</div>
					</div>

					<!-- Receiver & AI ON/OFF Controls Bar -->
					<div class="bg-[#0f172a] border border-slate-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
						<div class="flex flex-wrap items-center gap-2">
							<!-- AI Toggle 1: Face Detection + Recognition -->
							<button
								type="button"
								class="px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-all"
								:class="aiFaceEnabled ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-lg shadow-emerald-500/10' : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'"
								@click="toggleAiFace"
							>
								<UIcon name="i-heroicons-face-smile" class="w-4 h-4" />
								AI Wajah (FaceJS): {{ loadingFaceModel ? 'Loading...' : aiFaceEnabled ? 'ON' : 'OFF' }}
							</button>

							<!-- AI Toggle 2: Object / Item Detection -->
							<button
								type="button"
								class="px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-all"
								:class="aiObjectEnabled ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300 shadow-lg shadow-cyan-500/10' : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'"
								@click="toggleAiObject"
							>
								<UIcon name="i-heroicons-cube" class="w-4 h-4" />
								AI Benda (COCO-SSD): {{ loadingObjectModel ? 'Loading...' : aiObjectEnabled ? 'ON' : 'OFF' }}
							</button>

							<button
								type="button"
								class="px-3 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-all"
								:class="isMirrored ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-300' : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'"
								@click="isMirrored = !isMirrored"
							>
								<UIcon name="i-heroicons-arrows-right-left" class="w-4 h-4" />
								Mirror: {{ isMirrored ? 'ON' : 'OFF' }}
							</button>

							<button
								type="button"
								class="px-3 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-all"
								:class="!isMuted ? 'bg-sky-500/15 border-sky-500/40 text-sky-300' : 'bg-amber-500/15 border-amber-500/40 text-amber-300'"
								@click="isMuted = !isMuted"
							>
								<UIcon :name="isMuted ? 'i-heroicons-speaker-x-mark' : 'i-heroicons-speaker-wave'" class="w-4 h-4" />
								Audio: {{ isMuted ? 'Muted' : 'ON' }}
							</button>

							<button
								type="button"
								:disabled="!hasRemoteStream"
								class="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-700 bg-slate-900 hover:bg-slate-800 text-white inline-flex items-center gap-1.5 disabled:opacity-40"
								@click="captureSnapshot"
							>
								<UIcon name="i-heroicons-camera" class="w-4 h-4 text-emerald-400" />
								Snapshot PNG
							</button>

							<button
								type="button"
								class="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 inline-flex items-center gap-1.5"
								@click="toggleFullscreen"
							>
								<UIcon name="i-heroicons-arrows-pointing-out" class="w-4 h-4" />
								Fullscreen
							</button>
						</div>

						<div class="flex items-center gap-2 text-xs">
							<span class="text-slate-400">Rute:</span>
							<select
								v-model="networkMode"
								class="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-emerald-500"
								@change="requestRenegotiation"
							>
								<option value="dual_auto">Dual-Mode Auto (LAN P2P + STUN/TURN)</option>
								<option value="lan_only">LAN Direct Only</option>
								<option value="turn_relay">Internet TURN Relay</option>
							</select>
						</div>
					</div>

					<!-- Live AI Detections Summary Strip -->
					<div
						v-if="aiFaceEnabled || aiObjectEnabled"
						class="bg-[#0f172a] border border-slate-800 rounded-2xl p-3.5 space-y-2 text-xs"
					>
						<div class="flex flex-wrap items-center justify-between gap-2">
							<span class="font-bold text-slate-200">Hasil Deteksi AI Real-Time:</span>
							<span class="text-[11px] font-mono text-slate-400">
								Wajah Terdeteksi: <strong class="text-emerald-400">{{ detectedFacesList.length }}</strong> •
								Benda Terdeteksi: <strong class="text-cyan-400">{{ detectedObjectsList.length }}</strong>
							</span>
						</div>
						<div class="flex flex-wrap gap-1.5">
							<span
								v-for="(f, idx) in detectedFacesList"
								:key="`f_${idx}`"
								class="px-2.5 py-1 rounded-lg font-semibold border"
								:class="f.matched ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-amber-500/15 border-amber-500/40 text-amber-300'"
							>
								{{ f.label }} ({{ f.matched ? `${f.confidencePercent}%` : 'Belum Dilatih' }}) {{ f.expression ? `• ${f.expression}` : '' }}
							</span>
							<span
								v-for="(obj, idx) in detectedObjectsList"
								:key="`o_${idx}`"
								class="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-medium"
							>
								{{ obj.displayLabel }} ({{ obj.score }}%)
							</span>
							<span v-if="!detectedFacesList.length && !detectedObjectsList.length" class="text-slate-500">
								Menunggu objek/wajah masuk frame kamera...
							</span>
						</div>
					</div>
				</div>

				<!-- Right Sidebar: Enter Room Code + AI Face Training Model + Stats -->
				<aside class="space-y-4">
					<!-- Viewer Enters Room ID from /cam -->
					<div class="bg-[#0f172a] border border-slate-800 rounded-2xl p-4 space-y-3 shadow-xl">
						<p class="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
							Masukkan Kode Kamera (/cam)
						</p>
						<div class="flex gap-2">
							<input
								v-model="roomIdInput"
								type="text"
								maxlength="8"
								placeholder="PIN 6-Digit"
								:disabled="isJoined"
								class="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-emerald-400 font-mono text-lg font-bold tracking-[0.2em] uppercase focus:outline-none focus:border-emerald-500 disabled:opacity-60"
							/>
							<button
								v-if="!isJoined"
								type="button"
								class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap"
								@click="connectToCameraRoom"
							>
								Lihat Stream
							</button>
							<button
								v-else
								type="button"
								class="px-3.5 py-2 rounded-xl bg-red-600/80 hover:bg-red-500 text-white text-xs font-bold whitespace-nowrap"
								@click="disconnectViewerRoom"
							>
								Keluar
							</button>
						</div>
						<p v-if="isJoined" class="text-[11px] text-slate-400">
							Terhubung ke Kode <strong class="font-mono text-emerald-400">{{ roomIdInput }}</strong>
						</p>
					</div>

					<!-- Face Recognition Training Panel -->
					<div class="bg-[#0f172a] border border-slate-800 rounded-2xl p-4 space-y-3 text-xs shadow-xl">
						<div class="flex items-center justify-between">
							<h3 class="font-bold text-slate-200">Training Model Wajah (FaceJS)</h3>
							<span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[10px]">
								{{ trainedProfiles.length }} Profil
							</span>
						</div>

						<div class="space-y-2">
							<input
								v-model="trainForm.label"
								type="text"
								placeholder="Nama / Label (mis: Dr. Budi)"
								class="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-emerald-500"
							/>
							<input
								v-model="trainForm.roleTag"
								type="text"
								placeholder="Kategori (Dokter / Staf / Tamu)"
								class="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-emerald-500"
							/>
							<button
								type="button"
								:disabled="trainingBusy || !hasRemoteStream"
								class="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-xs transition-all"
								@click="captureAndTrainFromStream"
							>
								{{ trainingBusy ? 'Mengekstrak 128-D Descriptor...' : 'Capture & Train Wajah (3 Sampel Live)' }}
							</button>

							<label class="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs text-center block cursor-pointer">
								Atau Upload Foto untuk Training
								<input type="file" accept="image/*" class="hidden" @change="trainFromUploadedFile" />
							</label>
						</div>

						<!-- Enrolled Faces List -->
						<div class="space-y-1.5 max-h-40 overflow-y-auto pt-2 border-t border-slate-800">
							<div v-if="!trainedProfiles.length" class="text-[11px] text-slate-500 text-center py-2">
								Belum ada wajah dilatih.
							</div>
							<div
								v-for="prof in trainedProfiles"
								:key="prof._id"
								class="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-950/70 border border-slate-800"
							>
								<div class="min-w-0">
									<p class="font-semibold text-white truncate">{{ prof.label }}</p>
									<p class="text-[10px] text-slate-400">{{ prof.roleTag }} • {{ prof.sampleCount }} sampel</p>
								</div>
								<button
									type="button"
									class="text-red-400 hover:text-red-300 p-1"
									title="Hapus model wajah"
									@click="deleteTrainedFace(prof._id)"
								>
									<UIcon name="i-heroicons-trash" class="w-3.5 h-3.5" />
								</button>
							</div>
						</div>
					</div>

					<!-- Live Stats -->
					<div class="bg-[#0f172a] border border-slate-800 rounded-2xl p-4 space-y-2 text-xs">
						<h3 class="font-bold text-slate-200 border-b border-slate-800 pb-2">Statistik Koneksi Langsung</h3>
						<div class="flex justify-between text-slate-400">
							<span>Resolusi Masuk:</span>
							<span class="font-mono text-white">{{ telemetry.resolution }}</span>
						</div>
						<div class="flex justify-between text-slate-400">
							<span>Frame Rate:</span>
							<span class="font-mono text-white">{{ telemetry.fps }} FPS</span>
						</div>
						<div class="flex justify-between text-slate-400">
							<span>Bitrate:</span>
							<span class="font-mono text-white">{{ telemetry.bitrateLabel }}</span>
						</div>
						<div class="flex justify-between text-slate-400">
							<span>Latensi (RTT):</span>
							<span class="font-mono text-white">{{ telemetry.rttMs }} ms</span>
						</div>
						<div class="flex justify-between text-slate-400">
							<span>Jalur ICE:</span>
							<span class="font-mono text-cyan-400">{{ telemetry.routeType }}</span>
						</div>
						<div class="flex justify-between text-slate-400">
							<span>Codec Aktif:</span>
							<span class="font-mono text-indigo-400">{{ telemetry.codec || '-' }}</span>
						</div>
					</div>
				</aside>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
	import { io, type Socket } from 'socket.io-client';
	import {
		applyHardwareCodecPreference,
		buildIceConfiguration,
		type NetworkMode,
	} from '~/utils/droidcam-webrtc';
	import {
		findBestFaceMatch,
		formatDetectedObjectLabel,
	} from '~/utils/face-recognition';

	definePageMeta({ layout: false });
	useHead({ title: 'DroidCam Viewer & AI Vision (/view)' });

	const route = useRoute();
	const toast = useToast();

	const stageContainerRef = ref<HTMLElement | null>(null);
	const remoteVideoRef = ref<HTMLVideoElement | null>(null);
	const overlayCanvasRef = ref<HTMLCanvasElement | null>(null);

	// Viewer ENTERS the code issued by /cam (or auto-reads ?room= from /cam QR scan)
	const roomIdInput = ref(String(route.query.room || '').toUpperCase());
	const isJoined = ref(false);
	const socketConnected = ref(false);
	const hasRemoteStream = ref(false);
	const isMirrored = ref(false);
	const isMuted = ref(true);
	const networkMode = ref<NetworkMode>('dual_auto');
	const connStatus = ref<'idle' | 'waiting' | 'negotiating' | 'connected' | 'reconnecting'>('idle');

	// AI Toggles & Training State
	const aiFaceEnabled = ref(false);
	const aiObjectEnabled = ref(false);
	const loadingFaceModel = ref(false);
	const loadingObjectModel = ref(false);
	const trainingBusy = ref(false);
	const trainedProfiles = ref<any[]>([]);
	const trainForm = reactive({ label: '', roleTag: 'Staf / Dokter' });
	const detectedFacesList = ref<Array<{ label: string; matched: boolean; confidencePercent: number; expression?: string }>>([]);
	const detectedObjectsList = ref<Array<{ className: string; displayLabel: string; score: number }>>([]);

	const telemetry = reactive({
		resolution: '-',
		fps: 0,
		bitrateLabel: '0 kbps',
		rttMs: 0,
		routeType: '-',
		codec: '',
	});

	let socket: Socket | null = null;
	let pc: RTCPeerConnection | null = null;
	let remoteFallbackStream: MediaStream | null = null;
	let iceServersCache: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
	let pendingCandidates: RTCIceCandidateInit[] = [];
	let statsTimer: ReturnType<typeof setInterval> | null = null;
	let aiRafTimer: ReturnType<typeof setTimeout> | null = null;
	let prevBytesReceived = 0;
	let prevStatsTs = 0;

	let faceapiMod: any = null;
	let faceModelsLoaded = false;
	let cocoModel: any = null;

	const statusPillClass = computed(() => {
		if (connStatus.value === 'connected') return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300';
		if (connStatus.value === 'reconnecting' || connStatus.value === 'negotiating') return 'bg-amber-500/15 border-amber-500/40 text-amber-300';
		if (connStatus.value === 'waiting') return 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300';
		return 'bg-slate-800 border-slate-700 text-slate-300';
	});

	const statusDotClass = computed(() => {
		if (connStatus.value === 'connected') return 'bg-emerald-400 animate-pulse';
		if (connStatus.value === 'reconnecting' || connStatus.value === 'negotiating') return 'bg-amber-400 animate-ping';
		if (connStatus.value === 'waiting') return 'bg-cyan-400';
		return 'bg-slate-400';
	});

	const statusText = computed(() => {
		switch (connStatus.value) {
			case 'connected':
				return 'TERHUBUNG (LIVE)';
			case 'negotiating':
				return 'NEGOSIASI WEBRTC...';
			case 'reconnecting':
				return 'RECONNECTING...';
			case 'waiting':
				return 'MENUNGGU KAMERA';
			default:
				return 'MASUKKAN KODE';
		}
	});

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

	function clearOverlayCanvasIfIdle() {
		if (!aiFaceEnabled.value && !aiObjectEnabled.value && overlayCanvasRef.value) {
			const ctx = overlayCanvasRef.value.getContext('2d');
			ctx?.clearRect(0, 0, overlayCanvasRef.value.width, overlayCanvasRef.value.height);
		}
	}

	async function runAiDetectionFrame() {
		const video = remoteVideoRef.value;
		const canvas = overlayCanvasRef.value;
		if (!video || !canvas || !hasRemoteStream.value || video.videoWidth === 0) return;

		if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
			canvas.width = video.videoWidth;
			canvas.height = video.videoHeight;
		}
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.clearRect(0, 0, canvas.width, canvas.height);

		const mapX = (x: number, w: number) => (isMirrored.value ? canvas.width - x - w : x);

		// 1. FaceJS Detection & Recognition
		if (aiFaceEnabled.value && faceModelsLoaded && faceapiMod) {
			try {
				const detections = await faceapiMod
					.detectAllFaces(video, new faceapiMod.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 }))
					.withFaceLandmarks(true)
					.withFaceExpressions()
					.withFaceDescriptors();

				const facesSummary: typeof detectedFacesList.value = [];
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
					ctx.fillStyle = match.matched ? 'rgba(16,185,129,0.9)' : 'rgba(245,158,11,0.9)';
					ctx.fillRect(drawX, Math.max(0, box.y - 24), tw, 22);
					ctx.fillStyle = '#070b12';
					ctx.fillText(textLabel, drawX + 6, Math.max(16, box.y - 8));
				}
				detectedFacesList.value = facesSummary;
			} catch {
				// Ignore transient frame error
			}
		}

		// 2. COCO-SSD Object / Item Detection
		if (aiObjectEnabled.value && cocoModel) {
			try {
				const preds = await cocoModel.detect(video, 12, 0.45);
				const objSummary: typeof detectedObjectsList.value = [];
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
					ctx.fillStyle = 'rgba(6,182,212,0.88)';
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
		aiRafTimer = setTimeout(run, 120);
	}

	async function captureAndTrainFromStream() {
		if (!trainForm.label.trim()) {
			toast.add({ title: 'Masukkan nama/label wajah terlebih dahulu', color: 'amber' });
			return;
		}
		if (!remoteVideoRef.value || !hasRemoteStream.value) return;

		trainingBusy.value = true;
		try {
			const fapi = await ensureFaceApiLoaded();
			const descriptors: number[][] = [];
			for (let i = 0; i < 3; i++) {
				const det = await fapi
					.detectSingleFace(remoteVideoRef.value, new fapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 }))
					.withFaceLandmarks(true)
					.withFaceDescriptor();
				if (det?.descriptor) {
					descriptors.push(Array.from(det.descriptor));
				}
				await new Promise((r) => setTimeout(r, 180));
			}

			if (!descriptors.length) {
				toast.add({
					title: 'Wajah tidak terdeteksi jelas di frame',
					description: 'Arahkan wajah lebih jelas ke kamera lalu coba lagi.',
					color: 'amber',
				});
				return;
			}

			await $fetch('/api/droidcam/faces', {
				method: 'POST',
				body: {
					label: trainForm.label.trim(),
					roleTag: trainForm.roleTag.trim() || 'Staf / Umum',
					descriptors,
				},
			});

			toast.add({
				title: `Training Wajah "${trainForm.label}" Berhasil`,
				description: `${descriptors.length} sampel embedding 128-D disimpan ke model.`,
				color: 'emerald',
			});
			trainForm.label = '';
			await loadTrainedFaces();
		} catch (err: any) {
			toast.add({ title: 'Training gagal', description: err?.message, color: 'red' });
		} finally {
			trainingBusy.value = false;
		}
	}

	async function trainFromUploadedFile(ev: Event) {
		const input = ev.target as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		if (!trainForm.label.trim()) {
			toast.add({ title: 'Isi Nama / Label sebelum memilih foto', color: 'amber' });
			input.value = '';
			return;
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
				toast.add({ title: 'Tidak ditemukan wajah di foto tersebut', color: 'amber' });
				return;
			}

			await $fetch('/api/droidcam/faces', {
				method: 'POST',
				body: {
					label: trainForm.label.trim(),
					roleTag: trainForm.roleTag.trim() || 'Staf / Umum',
					descriptors: [Array.from(det.descriptor)],
				},
			});
			toast.add({ title: `Model wajah "${trainForm.label}" tersimpan`, color: 'emerald' });
			trainForm.label = '';
			await loadTrainedFaces();
		} catch (err: any) {
			toast.add({ title: 'Gagal memproses foto', description: err?.message, color: 'red' });
		} finally {
			trainingBusy.value = false;
			input.value = '';
		}
	}

	async function deleteTrainedFace(id: string) {
		await $fetch(`/api/droidcam/faces/${id}`, { method: 'DELETE' });
		await loadTrainedFaces();
	}

	function setupPeerConnection() {
		if (pc) pc.close();
		pendingCandidates = [];
		remoteFallbackStream = new MediaStream();
		pc = new RTCPeerConnection(
			buildIceConfiguration(networkMode.value, iceServersCache),
		);

		pc.ontrack = (ev) => {
			if (!remoteVideoRef.value) return;
			const targetStream = ev.streams?.[0] || remoteFallbackStream!;
			if (!ev.streams?.[0] && ev.track) {
				targetStream.addTrack(ev.track);
			}
			if (remoteVideoRef.value.srcObject !== targetStream) {
				remoteVideoRef.value.srcObject = targetStream;
			}
			remoteVideoRef.value.play().catch(() => {});
			hasRemoteStream.value = true;
		};

		pc.onicecandidate = (ev) => {
			if (ev.candidate && socket?.connected) {
				socket.emit('droidcam:signal', {
					roomId: roomIdInput.value,
					targetRole: 'sender',
					type: 'ice-candidate',
					data: ev.candidate.toJSON(),
				});
			}
		};

		pc.onconnectionstatechange = () => {
			if (!pc) return;
			if (pc.connectionState === 'connected') {
				connStatus.value = 'connected';
			} else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
				connStatus.value = 'reconnecting';
			}
		};
	}

	async function collectWebrtcStats() {
		if (!pc || pc.connectionState !== 'connected') return;
		const stats = await pc.getStats();
		let codecId = '';

		stats.forEach((report: any) => {
			if (report.type === 'inbound-rtp' && report.kind === 'video') {
				if (report.frameWidth && report.frameHeight) {
					telemetry.resolution = `${report.frameWidth}x${report.frameHeight}`;
				}
				telemetry.fps = Math.round(report.framesPerSecond || 0);
				if (report.codecId) codecId = report.codecId;

				const now = report.timestamp;
				if (prevStatsTs > 0 && now > prevStatsTs && report.bytesReceived >= prevBytesReceived) {
					const bps = ((report.bytesReceived - prevBytesReceived) * 8 * 1000) / (now - prevStatsTs);
					telemetry.bitrateLabel =
						bps >= 1_000_000
							? `${(bps / 1_000_000).toFixed(2)} Mbps`
							: `${Math.round(bps / 1000)} kbps`;
				}
				prevBytesReceived = report.bytesReceived;
				prevStatsTs = now;
			}

			if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.nominated) {
				telemetry.rttMs = Math.round((report.currentRoundTripTime || 0) * 1000);
				const localCand: any = stats.get(report.localCandidateId);
				const cType = localCand?.candidateType || 'host';
				telemetry.routeType =
					cType === 'host'
						? 'LAN P2P (Direct)'
						: cType === 'relay'
							? 'TURN Relay'
							: `STUN (${cType})`;
			}
		});

		if (codecId) {
			const codecReport: any = stats.get(codecId);
			if (codecReport?.mimeType) {
				telemetry.codec = codecReport.mimeType.replace('video/', '').toUpperCase();
			}
		}
	}

	function ensureSocketConnected(): Promise<Socket> {
		if (socket?.connected) return Promise.resolve(socket);
		return new Promise((resolve, reject) => {
			if (!socket) {
				socket = io({ transports: ['polling', 'websocket'] });
				socket.on('connect', () => {
					socketConnected.value = true;
					if (isJoined.value && roomIdInput.value) {
						socket?.emit('droidcam:join', { roomId: roomIdInput.value, role: 'receiver' });
					}
				});
				socket.on('disconnect', () => {
					socketConnected.value = false;
				});
				socket.on('droidcam:peer-left', (ev: any) => {
					if (ev?.role === 'sender') {
						hasRemoteStream.value = false;
						connStatus.value = 'waiting';
						pc?.close();
						pc = null;
					}
				});
				socket.on('droidcam:signal', async (msg: any) => {
					if (msg.type === 'offer' && msg.data) {
						connStatus.value = 'negotiating';
						setupPeerConnection();
						await pc!.setRemoteDescription(new RTCSessionDescription(msg.data));
						applyHardwareCodecPreference(pc!);
						const answer = await pc!.createAnswer();
						await pc!.setLocalDescription(answer);
						for (const c of pendingCandidates) {
							await pc!.addIceCandidate(new RTCIceCandidate(c));
						}
						pendingCandidates = [];
						socket?.emit('droidcam:signal', {
							roomId: roomIdInput.value,
							targetRole: 'sender',
							type: 'answer',
							data: pc!.localDescription,
						});
					} else if (msg.type === 'ice-candidate' && msg.data) {
						if (pc?.remoteDescription) {
							await pc.addIceCandidate(new RTCIceCandidate(msg.data));
						} else {
							pendingCandidates.push(msg.data);
						}
					}
				});
			}

			if (socket.connected) {
				resolve(socket);
				return;
			}
			const timer = setTimeout(() => reject(new Error('Socket timeout')), 8000);
			socket.once('connect', () => {
				clearTimeout(timer);
				resolve(socket!);
			});
		});
	}

	async function connectToCameraRoom() {
		if (!roomIdInput.value.trim()) {
			toast.add({ title: 'Masukkan kode 6-digit dari layar Kamera (/cam)', color: 'amber' });
			return;
		}
		try {
			const s = await ensureSocketConnected();
			s.emit(
				'droidcam:join',
				{ roomId: roomIdInput.value, role: 'receiver' },
				(ack: any) => {
					if (!ack?.ok) {
						toast.add({ title: 'Room penuh / tidak valid', description: ack?.message, color: 'red' });
						return;
					}
					roomIdInput.value = ack.roomId;
					isJoined.value = true;
					connStatus.value = ack.peerReady ? 'negotiating' : 'waiting';
				},
			);
		} catch (err: any) {
			toast.add({ title: 'Gagal terhubung ke server', description: err?.message, color: 'red' });
		}
	}

	function disconnectViewerRoom() {
		socket?.emit('droidcam:leave');
		pc?.close();
		pc = null;
		isJoined.value = false;
		hasRemoteStream.value = false;
		connStatus.value = 'idle';
	}

	function requestRenegotiation() {
		if (!isJoined.value) return;
		socket?.emit('droidcam:signal', {
			roomId: roomIdInput.value,
			targetRole: 'sender',
			type: 'renegotiate',
			data: {},
		});
	}

	function toggleFullscreen() {
		if (!stageContainerRef.value) return;
		if (document.fullscreenElement) {
			document.exitFullscreen().catch(() => {});
		} else {
			stageContainerRef.value.requestFullscreen?.().catch(() => {});
		}
	}

	function captureSnapshot() {
		const video = remoteVideoRef.value;
		if (!video || !video.videoWidth) return;
		const canvas = document.createElement('canvas');
		canvas.width = video.videoWidth;
		canvas.height = video.videoHeight;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.save();
		if (isMirrored.value) {
			ctx.translate(canvas.width, 0);
			ctx.scale(-1, 1);
		}
		ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
		ctx.restore();
		// Composite AI overlay when active
		if ((aiFaceEnabled.value || aiObjectEnabled.value) && overlayCanvasRef.value) {
			ctx.drawImage(overlayCanvasRef.value, 0, 0, canvas.width, canvas.height);
		}
		const a = document.createElement('a');
		a.href = canvas.toDataURL('image/png');
		a.download = `droidcam-snapshot-${roomIdInput.value || 'cam'}-${Date.now()}.png`;
		a.click();
	}

	onMounted(async () => {
		try {
			const iceRes: any = await $fetch('/api/droidcam/ice-config');
			if (iceRes?.data?.iceServers) {
				iceServersCache = iceRes.data.iceServers;
			}
		} catch {
			// fallback STUN
		}

		await Promise.all([
			loadTrainedFaces(),
			ensureSocketConnected().catch(() => {}),
		]);

		if (roomIdInput.value) {
			await connectToCameraRoom();
		}
		statsTimer = setInterval(collectWebrtcStats, 1000);
	});

	onUnmounted(() => {
		if (statsTimer) clearInterval(statsTimer);
		if (aiRafTimer) clearTimeout(aiRafTimer);
		disconnectViewerRoom();
		socket?.disconnect();
	});
</script>
