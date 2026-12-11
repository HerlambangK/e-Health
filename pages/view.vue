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

						<canvas
							v-show="hasRemoteStream && (ai.aiFaceEnabled.value || ai.aiObjectEnabled.value || ai.aiTextEnabled.value)"
							ref="overlayCanvasRef"
							class="absolute inset-0 z-10 w-full h-full object-contain pointer-events-none"
						/>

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
							<button
								type="button"
								class="px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-all"
								:class="ai.aiFaceEnabled.value ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-lg shadow-emerald-500/10' : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'"
								@click="ai.toggleAiFace"
							>
								<UIcon name="i-heroicons-face-smile" class="w-4 h-4" />
								AI Wajah (FaceJS): {{ ai.loadingFaceModel.value ? 'Loading...' : ai.aiFaceEnabled.value ? 'ON' : 'OFF' }}
							</button>

							<button
								type="button"
								class="px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-all"
								:class="ai.aiObjectEnabled.value ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300 shadow-lg shadow-cyan-500/10' : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'"
								@click="ai.toggleAiObject"
							>
								<UIcon name="i-heroicons-cube" class="w-4 h-4" />
								AI Benda (COCO-SSD): {{ ai.loadingObjectModel.value ? 'Loading...' : ai.aiObjectEnabled.value ? 'ON' : 'OFF' }}
							</button>

							<button
								type="button"
								class="px-3 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition-all"
								:class="ai.aiTextEnabled.value ? 'bg-amber-500/20 border-amber-400 text-amber-300 shadow-lg shadow-amber-500/10' : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'"
								@click="ai.toggleAiText"
							>
								<UIcon name="i-heroicons-document-text" class="w-4 h-4" />
								AI Teks/OCR: {{ ai.loadingTextModel.value ? `Loading ${ai.textModelProgress.value}%` : ai.aiTextEnabled.value ? 'ON' : 'OFF' }}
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
						v-if="ai.aiFaceEnabled.value || ai.aiObjectEnabled.value || ai.aiTextEnabled.value"
						class="bg-[#0f172a] border border-slate-800 rounded-2xl p-3.5 space-y-2 text-xs"
					>
						<div class="flex flex-wrap items-center justify-between gap-2">
							<span class="font-bold text-slate-200">Hasil Deteksi AI Real-Time:</span>
							<span class="text-[11px] font-mono text-slate-400">
								Wajah: <strong class="text-emerald-400">{{ ai.detectedFacesList.value.length }}</strong> •
								Benda: <strong class="text-cyan-400">{{ ai.detectedObjectsList.value.length }}</strong> •
								Teks: <strong class="text-amber-400">{{ ai.detectedTextList.value.length }}</strong>
							</span>
						</div>
						<div class="flex flex-wrap gap-1.5">
							<span
								v-for="(f, idx) in ai.detectedFacesList.value"
								:key="`f_${idx}`"
								class="px-2.5 py-1 rounded-lg font-semibold border"
								:class="f.matched ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-amber-500/15 border-amber-500/40 text-amber-300'"
							>
								{{ f.label }} ({{ f.matched ? `${f.confidencePercent}%` : 'Belum Dilatih' }}) {{ f.direction && f.direction !== 'depan' ? `• hadap ${f.direction}` : '' }} {{ f.expression ? `• ${f.expression}` : '' }}
							</span>
							<span
								v-for="(obj, idx) in ai.detectedObjectsList.value"
								:key="`o_${idx}`"
								class="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-medium"
							>
								{{ obj.displayLabel }} ({{ obj.score }}%)
							</span>
							<span
								v-for="(t, idx) in ai.detectedTextList.value"
								:key="`t_${idx}`"
								class="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 font-medium max-w-full truncate"
								:title="t.text"
							>
								{{ t.text }} <span class="text-amber-400/80 text-[10px]">({{ t.confidence }}%)</span>
							</span>
							<span v-if="!ai.detectedFacesList.value.length && !ai.detectedObjectsList.value.length && !ai.detectedTextList.value.length" class="text-slate-500">
								Menunggu objek/wajah/teks masuk frame kamera...
							</span>
						</div>

						<p v-if="ai.aiTextEnabled.value && ai.loadingTextModel.value" class="text-[11px] text-amber-200/90">
							Menyiapkan OCR Tesseract ({{ ai.textModelProgress.value }}%) — {{ ai.textModelStatus.value || 'mengunduh data bahasa...' }}
						</p>
						<p v-if="ai.aiTextEnabled.value && ai.detectedTextFullText.value" class="text-[11px] text-slate-400 leading-relaxed">
							<span class="text-slate-500">Teks terbaca: </span>{{ ai.detectedTextFullText.value }}
						</p>

						<!-- Presence / Leaving Camera Alert -->
						<div
							v-if="ai.absenceAlert.value"
							class="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 flex items-center gap-2 text-[11px] font-semibold"
						>
							<UIcon name="i-heroicons-exclamation-triangle" class="w-4 h-4 text-red-400 shrink-0" />
							<span>{{ ai.absenceMessage.value }}</span>
						</div>
						<div
							v-else-if="ai.presenceStatus.value === 'PRESENT'"
							class="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 flex items-center justify-between text-[11px]"
						>
							<span>Status Kamera: <strong>Target Terdeteksi Aktif</strong></span>
							<span class="font-mono text-[10px]">{{ ai.lastSeenSummary.value }}</span>
						</div>
					</div>
				</div>

				<!-- Right Sidebar: Clean Overflow-Free Join Card + Active AI Summary + Stats (NO model upload on /view) -->
				<aside class="space-y-4 min-w-0">
					<!-- Viewer Enters Room ID from /cam (Fixed: zero horizontal overflow!) -->
					<div class="bg-[#0f172a] border border-slate-800 rounded-2xl p-4 space-y-3 shadow-xl overflow-hidden">
						<p class="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
							Masukkan Kode Kamera (/cam)
						</p>
						<div class="space-y-2.5">
							<input
								v-model="roomIdInput"
								type="text"
								maxlength="8"
								placeholder="PIN 6-Digit"
								:disabled="isJoined"
								class="w-full min-w-0 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-emerald-400 font-mono text-xl text-center font-bold tracking-[0.25em] uppercase focus:outline-none focus:border-emerald-500 disabled:opacity-60"
							/>
							<button
								v-if="!isJoined"
								type="button"
								class="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white text-xs font-bold shadow-lg shadow-emerald-600/20 transition-all"
								@click="connectToCameraRoom"
							>
								Join Stream
							</button>
							<button
								v-else
								type="button"
								class="w-full py-2.5 px-4 rounded-xl bg-red-600/85 hover:bg-red-500 text-white text-xs font-bold transition-all"
								@click="disconnectViewerRoom"
							>
								Putuskan Stream
							</button>
						</div>
						<p v-if="isJoined" class="text-[11px] text-slate-400 text-center">
							Terhubung ke Kode <strong class="font-mono text-emerald-400">{{ roomIdInput }}</strong>
						</p>
					</div>

					<!-- View-only Model Status Card (Upload & Training lives in /admin/ai-models & /cam) -->
					<div class="bg-[#0f172a] border border-slate-800 rounded-2xl p-4 space-y-2 text-xs">
						<div class="flex items-center justify-between gap-2">
							<h3 class="font-bold text-slate-200">Model AI Aktif</h3>
							<div class="flex items-center gap-1">
								<span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[10px]">
									{{ ai.trainedProfiles.value.length }} Wajah
								</span>
								<span class="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-mono text-[10px]">
									{{ ai.trainedObjectProfiles.value.length }} Benda
								</span>
							</div>
						</div>
						<p class="text-[11px] text-slate-400 leading-relaxed">
							Halaman Monitor hanya menampilkan stream dan kontrol <strong>ON/OFF AI Deteksi</strong>. Training wajah/benda dilakukan di <code class="text-emerald-400">/cam</code> atau Dashboard Admin. Deteksi teks/OCR berjalan langsung di browser viewer.
						</p>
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
	import { useDroidcamAiVision } from '~/composables/useDroidcamAiVision';
	import { computeContainRect } from '~/utils/overlay-layout';
	import {
		applyHardwareCodecPreference,
		buildIceConfiguration,
		type NetworkMode,
	} from '~/utils/droidcam-webrtc';

	definePageMeta({ layout: false });
	useHead({ title: 'DroidCam Viewer & AI Vision (/view)' });

	const route = useRoute();
	const toast = useToast();

	const stageContainerRef = ref<HTMLElement | null>(null);
	const remoteVideoRef = ref<HTMLVideoElement | null>(null);
	const overlayCanvasRef = ref<HTMLCanvasElement | null>(null);

	const roomIdInput = ref(String(route.query.room || '').toUpperCase());
	const isJoined = ref(false);
	const socketConnected = ref(false);
	const hasRemoteStream = ref(false);
	const isMirrored = ref(false);
	const isMuted = ref(true);
	const networkMode = ref<NetworkMode>('dual_auto');
	const connStatus = ref<'idle' | 'waiting' | 'negotiating' | 'connected' | 'reconnecting'>('idle');

	const ai = useDroidcamAiVision({
		getVideo: () => remoteVideoRef.value,
		getCanvas: () => overlayCanvasRef.value,
		isMirrored: () => isMirrored.value,
		isStreamActive: () => hasRemoteStream.value,
	});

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
	let prevBytesReceived = 0;
	let prevStatsTs = 0;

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
		if ((ai.aiFaceEnabled.value || ai.aiObjectEnabled.value || ai.aiTextEnabled.value) && overlayCanvasRef.value) {
			const overlay = overlayCanvasRef.value;
			// The overlay now uses a CSS-sized backing store (with letterboxing).
			// Copy only its visible video-content area onto the native-resolution
			// snapshot so boxes stay aligned instead of being stretched.
			const visible = computeContainRect(
				overlay.clientWidth,
				overlay.clientHeight,
				video.videoWidth,
				video.videoHeight,
			);
			if (visible.width > 0 && visible.height > 0 && overlay.width > 0 && overlay.height > 0) {
				const scaleX = overlay.width / Math.max(1, overlay.clientWidth);
				const scaleY = overlay.height / Math.max(1, overlay.clientHeight);
				ctx.drawImage(
					overlay,
					visible.x * scaleX,
					visible.y * scaleY,
					visible.width * scaleX,
					visible.height * scaleY,
					0,
					0,
					canvas.width,
					canvas.height,
				);
			}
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
			ai.loadTrainedFaces(),
			ensureSocketConnected().catch(() => {}),
		]);

		if (roomIdInput.value) {
			await connectToCameraRoom();
		}
		statsTimer = setInterval(collectWebrtcStats, 1000);
	});

	onUnmounted(() => {
		if (statsTimer) clearInterval(statsTimer);
		ai.stopAiLoop();
		disconnectViewerRoom();
		socket?.disconnect();
	});
</script>
