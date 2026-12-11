<template>
	<div class="min-h-screen bg-[#070b12] text-slate-100 flex flex-col">
		<!-- Top Compact Bar -->
		<header class="sticky top-0 z-20 backdrop-blur-md bg-[#0b111d]/90 border-b border-slate-800/80 px-4 py-3">
			<div class="max-w-xl mx-auto flex items-center justify-between gap-3">
				<div class="flex items-center gap-2.5 min-w-0">
					<div class="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20 shrink-0">
						<UIcon name="i-heroicons-video-camera" class="w-5 h-5" />
					</div>
					<div class="min-w-0">
						<h1 class="text-sm font-bold tracking-tight text-white truncate">DroidCam Studio — Camera &amp; AI (/cam)</h1>
						<p class="text-[11px] text-slate-400 truncate">
							Socket: <span :class="socketConnected ? 'text-emerald-400' : 'text-amber-400'">{{ socketConnected ? 'Terhubung' : 'Menghubungkan...' }}</span>
							• Masukkan kode di <code class="text-emerald-400">/view</code>
						</p>
					</div>
				</div>

				<span
					class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0"
					:class="statusPillClass"
				>
					<span class="w-2 h-2 rounded-full" :class="statusDotClass" />
					{{ connectionStateLabel }}
				</span>
			</div>
		</header>

		<main class="flex-1 w-full max-w-xl mx-auto p-4 space-y-4">
			<!-- HTTPS Requirement Notice -->
			<div
				v-if="!isSecureContextOk"
				class="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs space-y-1"
			>
				<p class="font-bold text-amber-300 flex items-center gap-1.5">
					<UIcon name="i-heroicons-shield-exclamation" class="w-4 h-4" />
					Kamera Membutuhkan HTTPS
				</p>
				<p class="text-[11px] text-amber-200/80 leading-relaxed">
					Browser HP memblokir kamera di alamat HTTP non-localhost. Buka halaman ini via <strong>HTTPS</strong> agar sensor kamera HP dapat diakses.
				</p>
			</div>

			<!-- Generated Room Code & QR Code (Issued by Camera / Streamer) -->
			<section class="bg-[#0f172a] border border-slate-800 rounded-2xl p-4 space-y-3 shadow-xl">
				<div class="flex items-center justify-between gap-3">
					<div class="min-w-0">
						<p class="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">Kode Kamera Anda (Masukkan di Viewer)</p>
						<p class="text-3xl font-mono font-extrabold tracking-[0.22em] text-emerald-400 mt-0.5">
							{{ roomId }}
						</p>
					</div>
					<div class="flex flex-col gap-1.5 shrink-0">
						<button
							type="button"
							class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700"
							@click="regenerateRoom"
						>
							Kode Baru
						</button>
						<button
							type="button"
							class="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-xs font-semibold text-emerald-300 border border-emerald-500/40"
							@click="showQr = !showQr"
						>
							{{ showQr ? 'Tutup QR' : 'Tampilkan QR' }}
						</button>
					</div>
				</div>

				<div v-if="showQr" class="pt-2 border-t border-slate-800 flex flex-col sm:flex-row items-center gap-4">
					<div v-if="qrDataUrl" class="bg-white p-2.5 rounded-xl shrink-0">
						<img :src="qrDataUrl" alt="QR Code untuk Viewer" class="w-28 h-28" />
					</div>
					<div class="space-y-2 text-xs flex-1 min-w-0">
						<p class="text-slate-300 leading-relaxed">
							Buka <strong class="text-white">/view</strong> di laptop lalu masukkan kode <strong class="font-mono text-emerald-400">{{ roomId }}</strong> atau pindai QR ini.
						</p>
						<button
							type="button"
							class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold border border-slate-700 inline-flex items-center gap-1.5"
							@click="copyViewerLink"
						>
							<UIcon name="i-heroicons-clipboard" class="w-3.5 h-3.5" />
							Salin Link Viewer (/view)
						</button>
					</div>
				</div>
			</section>

			<!-- Local Camera Preview + AI Bounding Box Canvas Overlay -->
			<section class="relative rounded-2xl overflow-hidden bg-black border border-slate-800 aspect-video shadow-2xl flex items-center justify-center">
				<video
					ref="localVideoRef"
					autoplay
					muted
					playsinline
					class="w-full h-full object-contain"
					:class="facingMode === 'user' ? '-scale-x-100' : ''"
				/>

				<canvas
					v-show="hasLocalStream && (ai.aiFaceEnabled.value || ai.aiObjectEnabled.value || ai.aiTextEnabled.value)"
					ref="camOverlayCanvasRef"
					class="absolute inset-0 z-10 w-full h-full object-contain pointer-events-none"
				/>

				<div
					v-if="!hasLocalStream"
					class="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center text-center p-6 gap-3"
				>
					<div class="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-emerald-400">
						<UIcon name="i-heroicons-camera" class="w-7 h-7" />
					</div>
					<p class="text-xs text-slate-300 max-w-xs">
						Aktifkan kamera agar preview, deteksi AI FaceJS/Benda, dan stream ke Viewer siap digunakan.
					</p>
					<button
						type="button"
						class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-lg shadow-emerald-600/20"
						@click="startCameraAndPublish"
					>
						Aktifkan Kamera &amp; Siapkan Stream
					</button>
				</div>

				<div
					v-if="hasLocalStream"
					class="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between px-3 py-1.5 rounded-xl bg-black/65 backdrop-blur-md border border-white/10 text-[11px] font-mono"
				>
					<span class="text-emerald-400 font-semibold">{{ actualResolutionText }}</span>
					<span class="text-slate-300">Wake Lock: {{ wakeLockActive ? 'ON' : 'OFF' }}</span>
				</div>
			</section>

			<!-- AI Detection ON/OFF Switches right on /cam -->
			<section class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
				<button
					type="button"
					class="py-3 px-3 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 transition-all"
					:class="ai.aiFaceEnabled.value ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-lg shadow-emerald-500/10' : 'bg-[#0f172a] border-slate-800 text-slate-300 hover:bg-slate-800'"
					@click="ai.toggleAiFace"
				>
					<UIcon name="i-heroicons-face-smile" class="w-4 h-4 shrink-0" />
					<span>AI Wajah (FaceJS): {{ ai.loadingFaceModel.value ? 'Loading...' : ai.aiFaceEnabled.value ? 'ON' : 'OFF' }}</span>
				</button>

				<button
					type="button"
					class="py-3 px-3 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 transition-all"
					:class="ai.aiObjectEnabled.value ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300 shadow-lg shadow-cyan-500/10' : 'bg-[#0f172a] border-slate-800 text-slate-300 hover:bg-slate-800'"
					@click="ai.toggleAiObject"
				>
					<UIcon name="i-heroicons-cube" class="w-4 h-4 shrink-0" />
					<span>AI Benda: {{ ai.loadingObjectModel.value ? 'Loading...' : ai.aiObjectEnabled.value ? 'ON' : 'OFF' }}</span>
				</button>

				<button
					type="button"
					class="py-3 px-3 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 transition-all"
					:class="ai.aiTextEnabled.value ? 'bg-amber-500/20 border-amber-400 text-amber-300 shadow-lg shadow-amber-500/10' : 'bg-[#0f172a] border-slate-800 text-slate-300 hover:bg-slate-800'"
					@click="ai.toggleAiText"
				>
					<UIcon name="i-heroicons-document-text" class="w-4 h-4 shrink-0" />
					<span>AI Teks/OCR: {{ ai.loadingTextModel.value ? `Loading ${ai.textModelProgress.value}%` : ai.aiTextEnabled.value ? 'ON' : 'OFF' }}</span>
				</button>
			</section>

			<!-- Live AI Detection Summary Chips on /cam -->
			<section
				v-if="ai.aiFaceEnabled.value || ai.aiObjectEnabled.value || ai.aiTextEnabled.value"
				class="bg-[#0f172a] border border-slate-800 rounded-2xl p-3.5 space-y-2 text-xs"
			>
				<div class="flex items-center justify-between">
					<span class="font-bold text-slate-200">Deteksi AI Live (/cam):</span>
					<span class="text-[11px] font-mono text-slate-400">
						Wajah: <strong class="text-emerald-400">{{ ai.detectedFacesList.value.length }}</strong> •
						Benda: <strong class="text-cyan-400">{{ ai.detectedObjectsList.value.length }}</strong> •
						Teks: <strong class="text-amber-400">{{ ai.detectedTextList.value.length }}</strong>
					</span>
				</div>
				<div class="flex flex-wrap gap-1.5">
					<span
						v-for="(f, idx) in ai.detectedFacesList.value"
						:key="`cf_${idx}`"
						class="px-2.5 py-1 rounded-lg font-semibold border"
						:class="f.matched ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-amber-500/15 border-amber-500/40 text-amber-300'"
					>
						{{ f.label }} ({{ f.matched ? `${f.confidencePercent}%` : 'Belum Dilatih' }}) {{ f.direction && f.direction !== 'depan' ? `• hadap ${f.direction}` : '' }} {{ f.expression ? `• ${f.expression}` : '' }}
					</span>
					<span
						v-for="(obj, idx) in ai.detectedObjectsList.value"
						:key="`co_${idx}`"
						class="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 font-medium"
					>
						{{ obj.displayLabel }} ({{ obj.score }}%)
					</span>
					<span v-if="!ai.detectedFacesList.value.length && !ai.detectedObjectsList.value.length && !ai.detectedTextList.value.length" class="text-slate-500">
						Arahkan kamera ke wajah, benda, atau teks...
					</span>
				</div>

				<!-- Real-Time Presence / Left-Camera Alert Banner -->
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
					<span>Status Kehadiran: <strong>Subjek / Objek Hadir di Kamera</strong></span>
					<span class="font-mono text-[10px]">{{ ai.lastSeenSummary.value }}</span>
				</div>
			</section>

			<!-- Live OCR Text Detection Panel /cam -->
			<section
				v-if="ai.aiTextEnabled.value"
				class="bg-[#0f172a] border border-amber-500/30 rounded-2xl p-3.5 space-y-2 text-xs"
			>
				<div class="flex items-center justify-between">
					<span class="font-bold text-amber-300 flex items-center gap-1.5">
						<UIcon name="i-heroicons-document-text" class="w-4 h-4" />
						Teks Terbaca di Depan Kamera:
					</span>
					<span class="text-[11px] font-mono text-slate-400">
						{{ ai.detectedTextList.value.length }} baris
						<span v-if="ai.ocrBusy.value" class="text-amber-400 animate-pulse">• memindai...</span>
					</span>
				</div>

				<p v-if="ai.loadingTextModel.value" class="text-[11px] text-amber-200/90">
					Menyiapkan mesin OCR Tesseract ({{ ai.textModelProgress.value }}%) — {{ ai.textModelStatus.value || 'mengunduh data bahasa...' }}
				</p>

				<div class="flex flex-wrap gap-1.5">
					<span
						v-for="(t, idx) in ai.detectedTextList.value"
						:key="`ct_${idx}`"
						class="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-200 font-medium max-w-full truncate"
						:title="t.text"
					>
						{{ t.text }} <span class="text-amber-400/80 text-[10px]">({{ t.confidence }}%)</span>
					</span>
					<span v-if="!ai.detectedTextList.value.length && !ai.loadingTextModel.value" class="text-slate-500">
						Arahkan kamera ke tulisan, label, atau dokumen...
					</span>
				</div>

				<p v-if="ai.detectedTextFullText.value" class="text-[11px] text-slate-400 leading-relaxed line-clamp-3">
					<span class="text-slate-500">Teks lengkap: </span>{{ ai.detectedTextFullText.value }}
				</p>
			</section>

			<!-- Face & Object Model Training Panel right on /cam -->
			<DroidcamFaceTrainingPanel
				:profiles="ai.trainedProfiles.value"
				:object-profiles="ai.trainedObjectProfiles.value"
				:busy="ai.trainingBusy.value"
				:stream-ready="hasLocalStream"
				:face-direction="ai.faceDirection.value"
				allow-upload
				@capture-train="(p, done) => ai.captureAndTrainFromStream(p.label, p.roleTag, p.pose).then(done)"
				@upload-train="(p, done) => ai.trainFromUploadedFile(p.label, p.roleTag, p.file).then(done)"
				@delete-profile="ai.deleteTrainedFace"
				@capture-train-object="(p, done) => ai.captureAndTrainObjectFromStream(p.label, p.categoryTag).then(done)"
				@upload-object="(p, done) => ai.trainObjectFromUploadedFile(p.label, p.categoryTag, '', p.file).then(done)"
				@delete-object="ai.deleteTrainedObject"
			/>

			<!-- Quick Camera Controls -->
			<section class="grid grid-cols-4 gap-2">
				<button
					type="button"
					class="py-2.5 px-2 rounded-xl border text-[11px] font-semibold flex flex-col items-center gap-1 transition-all"
					:class="hasLocalStream ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-[#0f172a] border-slate-800 text-slate-300'"
					@click="startCameraAndPublish"
				>
					<UIcon name="i-heroicons-arrow-path" class="w-4 h-4" />
					<span>{{ hasLocalStream ? 'Refresh' : 'Start Cam' }}</span>
				</button>

				<button
					type="button"
					class="py-2.5 px-2 rounded-xl border text-[11px] font-semibold flex flex-col items-center gap-1 transition-all"
					:class="micEnabled ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300' : 'bg-[#0f172a] border-slate-800 text-slate-400'"
					@click="toggleMic"
				>
					<UIcon :name="micEnabled ? 'i-heroicons-microphone' : 'i-heroicons-speaker-x-mark'" class="w-4 h-4" />
					<span>Mic {{ micEnabled ? 'ON' : 'MUTE' }}</span>
				</button>

				<button
					type="button"
					:disabled="!torchSupported"
					class="py-2.5 px-2 rounded-xl border text-[11px] font-semibold flex flex-col items-center gap-1 transition-all disabled:opacity-40"
					:class="torchOn ? 'bg-amber-500/20 border-amber-500/50 text-amber-300' : 'bg-[#0f172a] border-slate-800 text-slate-300'"
					@click="toggleTorch"
				>
					<UIcon name="i-heroicons-bolt" class="w-4 h-4" />
					<span>Flash {{ torchOn ? 'ON' : 'OFF' }}</span>
				</button>

				<button
					type="button"
					class="py-2.5 px-2 rounded-xl border text-[11px] font-semibold flex flex-col items-center gap-1 transition-all"
					:class="wakeLockDesired ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300' : 'bg-[#0f172a] border-slate-800 text-slate-400'"
					@click="toggleWakeLock"
				>
					<UIcon name="i-heroicons-sun" class="w-4 h-4" />
					<span>Wake {{ wakeLockDesired ? 'ON' : 'OFF' }}</span>
				</button>
			</section>

			<!-- Video Settings Card -->
			<section class="bg-[#0f172a] border border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
				<h2 class="font-bold text-slate-200 text-xs uppercase tracking-wider">Pengaturan Kamera &amp; Jaringan</h2>
				<div class="grid grid-cols-2 gap-3">
					<div>
						<label class="text-slate-400 block mb-1">Arah Kamera</label>
						<select
							v-model="facingMode"
							class="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-emerald-500"
							@change="restartLocalMedia"
						>
							<option value="environment">Kamera Belakang</option>
							<option value="user">Kamera Depan</option>
						</select>
					</div>
					<div>
						<label class="text-slate-400 block mb-1">Lensa Spesifik</label>
						<select
							v-model="selectedDeviceId"
							class="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-emerald-500"
							@change="restartLocalMedia"
						>
							<option value="">Otomatis</option>
							<option v-for="(d, idx) in cameraDevices" :key="d.deviceId" :value="d.deviceId">
								{{ d.label || `Kamera ${idx + 1}` }}
							</option>
						</select>
					</div>
					<div>
						<label class="text-slate-400 block mb-1">Resolusi Target</label>
						<select
							v-model="targetResolution"
							class="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-emerald-500"
							@change="restartLocalMedia"
						>
							<option value="4k">4K UHD (3840×2160)</option>
							<option value="1080p">Full HD (1920×1080)</option>
							<option value="720p">HD (1280×720)</option>
						</select>
					</div>
					<div>
						<label class="text-slate-400 block mb-1">Frame Rate</label>
						<select
							v-model.number="targetFps"
							class="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-emerald-500"
							@change="restartLocalMedia"
						>
							<option :value="30">30 FPS (Stabil)</option>
							<option :value="60">60 FPS (Smooth)</option>
						</select>
					</div>
				</div>

				<div>
					<label class="text-slate-400 block mb-1">Rute Konektivitas WebRTC</label>
					<select
						v-model="networkMode"
						class="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs focus:outline-none focus:border-emerald-500"
					>
						<option value="dual_auto">Dual-Mode Auto (LAN P2P + STUN/TURN Fallback)</option>
						<option value="lan_only">Mode Lokal Saja (Satu Wi-Fi/Hotspot Tanpa Internet)</option>
						<option value="turn_relay">Mode Internet TURN Relay</option>
					</select>
				</div>
			</section>
		</main>
	</div>
</template>

<script setup lang="ts">
	import QRCode from 'qrcode';
	import { io, type Socket } from 'socket.io-client';
	import DroidcamFaceTrainingPanel from '~/components/droidcam/FaceTrainingPanel.vue';
	import { useDroidcamAiVision } from '~/composables/useDroidcamAiVision';
	import {
		applyHardwareCodecPreference,
		applySenderAdaptiveBitrate,
		buildIceConfiguration,
		buildVideoConstraints,
		getFallbackResolutionChain,
		type NetworkMode,
		type ResolutionPreset,
	} from '~/utils/droidcam-webrtc';

	definePageMeta({ layout: false });
	useHead({ title: 'DroidCam Camera & AI (/cam)' });

	const toast = useToast();

	const localVideoRef = ref<HTMLVideoElement | null>(null);
	const camOverlayCanvasRef = ref<HTMLCanvasElement | null>(null);
	const isSecureContextOk = ref(true);
	const socketConnected = ref(false);
	const roomId = ref(String(Math.floor(100000 + Math.random() * 900000)));
	const qrDataUrl = ref('');
	const showQr = ref(true);
	const hasLocalStream = ref(false);
	const connectionState = ref<'waiting_viewer' | 'connecting' | 'connected' | 'reconnecting'>('waiting_viewer');

	const facingMode = ref<'environment' | 'user'>('environment');
	const selectedDeviceId = ref('');
	const cameraDevices = ref<MediaDeviceInfo[]>([]);
	const targetResolution = ref<ResolutionPreset>('1080p');
	const targetFps = ref<30 | 60>(30);
	const networkMode = ref<NetworkMode>('dual_auto');
	const micEnabled = ref(true);
	const torchSupported = ref(false);
	const torchOn = ref(false);
	const wakeLockDesired = ref(true);
	const wakeLockActive = ref(false);
	const actualResolutionText = ref('');

	const ai = useDroidcamAiVision({
		getVideo: () => localVideoRef.value,
		getCanvas: () => camOverlayCanvasRef.value,
		isMirrored: () => facingMode.value === 'user',
		isStreamActive: () => hasLocalStream.value,
	});

	let localStream: MediaStream | null = null;
	let socket: Socket | null = null;
	let pc: RTCPeerConnection | null = null;
	let iceServersCache: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
	let wakeLockSentinel: any = null;
	let pendingCandidates: RTCIceCandidateInit[] = [];
	let viewerJoined = false;

	const viewerJoinUrl = computed(() => {
		if (typeof window === 'undefined') return `/view?room=${roomId.value}`;
		return `${window.location.origin}/view?room=${roomId.value}`;
	});

	const statusPillClass = computed(() => {
		if (connectionState.value === 'connected') return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300';
		if (connectionState.value === 'reconnecting' || connectionState.value === 'connecting') return 'bg-amber-500/15 border-amber-500/40 text-amber-300';
		return 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300';
	});

	const statusDotClass = computed(() => {
		if (connectionState.value === 'connected') return 'bg-emerald-400 animate-pulse';
		if (connectionState.value === 'reconnecting' || connectionState.value === 'connecting') return 'bg-amber-400 animate-ping';
		return 'bg-cyan-400';
	});

	const connectionStateLabel = computed(() => {
		switch (connectionState.value) {
			case 'connected':
				return 'LIVE STREAMING';
			case 'connecting':
				return 'MENGHUBUNGKAN';
			case 'reconnecting':
				return 'RECONNECTING';
			default:
				return 'SIAP (MENUNGGU VIEWER)';
		}
	});

	async function updateQrCode() {
		try {
			qrDataUrl.value = await QRCode.toDataURL(viewerJoinUrl.value, {
				width: 180,
				margin: 1,
			});
		} catch {
			qrDataUrl.value = '';
		}
	}

	async function copyViewerLink() {
		try {
			await navigator.clipboard.writeText(viewerJoinUrl.value);
			toast.add({ title: 'Link /view berhasil disalin', color: 'emerald' });
		} catch {
			toast.add({ title: viewerJoinUrl.value, color: 'gray' });
		}
	}

	async function refreshCameraDevices() {
		if (!navigator.mediaDevices?.enumerateDevices) return;
		const list = await navigator.mediaDevices.enumerateDevices();
		cameraDevices.value = list.filter((d) => d.kind === 'videoinput');
	}

	async function requestWakeLock() {
		if (!wakeLockDesired.value || !(navigator as any).wakeLock) return;
		try {
			wakeLockSentinel = await (navigator as any).wakeLock.request('screen');
			wakeLockActive.value = true;
			wakeLockSentinel.addEventListener('release', () => {
				wakeLockActive.value = false;
			});
		} catch {
			wakeLockActive.value = false;
		}
	}

	async function toggleWakeLock() {
		wakeLockDesired.value = !wakeLockDesired.value;
		if (wakeLockDesired.value) {
			await requestWakeLock();
		} else if (wakeLockSentinel) {
			await wakeLockSentinel.release().catch(() => {});
			wakeLockSentinel = null;
			wakeLockActive.value = false;
		}
	}

	async function startLocalCamera(): Promise<MediaStream | null> {
		if (!navigator.mediaDevices?.getUserMedia) {
			toast.add({
				title: 'Akses Kamera Tidak Tersedia',
				description: 'Pastikan halaman dibuka melalui HTTPS.',
				color: 'red',
			});
			return null;
		}

		if (localStream) {
			localStream.getTracks().forEach((t) => t.stop());
		}

		const fallbackChain = getFallbackResolutionChain(targetResolution.value);
		let acquired: MediaStream | null = null;
		let usedPreset: ResolutionPreset = targetResolution.value;

		for (const preset of fallbackChain) {
			try {
				const videoConstraints = buildVideoConstraints({
					preset,
					fps: Number(targetFps.value) === 60 ? 60 : 30,
					facingMode: facingMode.value,
					deviceId: selectedDeviceId.value || undefined,
				});
				acquired = await navigator.mediaDevices.getUserMedia({
					video: videoConstraints,
					audio: {
						echoCancellation: true,
						noiseSuppression: true,
					},
				});
				usedPreset = preset;
				break;
			} catch {
				// Fallback to next lower preset
			}
		}

		if (!acquired) {
			toast.add({ title: 'Gagal mengakses kamera/mikrofon', color: 'red' });
			return null;
		}

		localStream = acquired;
		hasLocalStream.value = true;
		if (usedPreset !== targetResolution.value) {
			toast.add({ title: `Sensor fallback ke ${usedPreset.toUpperCase()}`, color: 'amber' });
		}

		localStream.getAudioTracks().forEach((t) => {
			t.enabled = micEnabled.value;
		});

		const videoTrack = localStream.getVideoTracks()[0];
		if (videoTrack) {
			const settings = videoTrack.getSettings();
			actualResolutionText.value = `${settings.width || '?'}×${settings.height || '?'} @ ${Math.round(settings.frameRate || 30)}fps`;
			const caps: any = videoTrack.getCapabilities?.() || {};
			torchSupported.value = Boolean(caps.torch);
			torchOn.value = false;
		}

		if (localVideoRef.value) {
			localVideoRef.value.srcObject = localStream;
			localVideoRef.value.play().catch(() => {});
		}

		await refreshCameraDevices();
		await requestWakeLock();
		return localStream;
	}

	async function startCameraAndPublish() {
		const stream = await startLocalCamera();
		if (stream && viewerJoined) {
			await startPeerNegotiation();
		}
	}

	async function restartLocalMedia() {
		const stream = await startLocalCamera();
		if (!stream || !pc) return;
		const newVideoTrack = stream.getVideoTracks()[0];
		const newAudioTrack = stream.getAudioTracks()[0];
		for (const sender of pc.getSenders()) {
			if (sender.track?.kind === 'video' && newVideoTrack) {
				await sender.replaceTrack(newVideoTrack);
			}
			if (sender.track?.kind === 'audio' && newAudioTrack) {
				await sender.replaceTrack(newAudioTrack);
			}
		}
		await applySenderAdaptiveBitrate(pc, targetResolution.value, Number(targetFps.value) === 60 ? 60 : 30);
	}

	function toggleMic() {
		micEnabled.value = !micEnabled.value;
		localStream?.getAudioTracks().forEach((t) => {
			t.enabled = micEnabled.value;
		});
	}

	async function toggleTorch() {
		const track = localStream?.getVideoTracks()[0];
		if (!track) return;
		const next = !torchOn.value;
		try {
			await track.applyConstraints({ advanced: [{ torch: next } as any] });
			torchOn.value = next;
		} catch {
			toast.add({ title: 'Flash/Torch tidak didukung kamera ini', color: 'amber' });
		}
	}

	async function startPeerNegotiation() {
		if (!localStream || !socket?.connected) return;
		if (pc) {
			pc.close();
			pc = null;
		}
		pendingCandidates = [];
		connectionState.value = 'connecting';

		pc = new RTCPeerConnection(
			buildIceConfiguration(networkMode.value, iceServersCache),
		);

		localStream.getTracks().forEach((track) => {
			pc!.addTrack(track, localStream!);
		});
		applyHardwareCodecPreference(pc);

		pc.onicecandidate = (ev) => {
			if (ev.candidate && socket?.connected) {
				socket.emit('droidcam:signal', {
					roomId: roomId.value,
					targetRole: 'receiver',
					type: 'ice-candidate',
					data: ev.candidate.toJSON(),
				});
			}
		};

		pc.onconnectionstatechange = () => {
			if (!pc) return;
			if (pc.connectionState === 'connected') {
				connectionState.value = 'connected';
			} else if (pc.connectionState === 'disconnected') {
				connectionState.value = 'reconnecting';
				pc.restartIce?.();
			} else if (pc.connectionState === 'failed') {
				connectionState.value = 'reconnecting';
				setTimeout(() => {
					if (viewerJoined) startPeerNegotiation();
				}, 1500);
			}
		};

		const offer = await pc.createOffer();
		await pc.setLocalDescription(offer);
		await applySenderAdaptiveBitrate(pc, targetResolution.value, Number(targetFps.value) === 60 ? 60 : 30);

		socket.emit('droidcam:signal', {
			roomId: roomId.value,
			targetRole: 'receiver',
			type: 'offer',
			data: pc.localDescription,
		});
	}

	function joinSenderRoom() {
		if (!socket?.connected) return;
		socket.emit(
			'droidcam:join',
			{ roomId: roomId.value, role: 'sender' },
			async (ack: any) => {
				if (!ack?.ok) {
					toast.add({
						title: 'Kode sedang dipakai',
						description: ack?.message,
						color: 'amber',
					});
					return;
				}
				viewerJoined = Boolean(ack.peerReady);
				if (viewerJoined) {
					if (!localStream) await startLocalCamera();
					if (localStream) await startPeerNegotiation();
				}
			},
		);
	}

	function regenerateRoom() {
		socket?.emit('droidcam:leave');
		pc?.close();
		pc = null;
		viewerJoined = false;
		connectionState.value = 'waiting_viewer';
		roomId.value = String(Math.floor(100000 + Math.random() * 900000));
		updateQrCode();
		joinSenderRoom();
	}

	onMounted(async () => {
		isSecureContextOk.value = window.isSecureContext;
		await Promise.all([
			updateQrCode(),
			ai.loadTrainedFaces(),
		]);
		try {
			const iceRes: any = await $fetch('/api/droidcam/ice-config');
			if (iceRes?.data?.iceServers) {
				iceServersCache = iceRes.data.iceServers;
			}
		} catch {
			// fallback default STUN
		}

		socket = io({ transports: ['polling', 'websocket'] });
		socket.on('connect', () => {
			socketConnected.value = true;
			joinSenderRoom();
		});
		socket.on('disconnect', () => {
			socketConnected.value = false;
		});
		socket.on('droidcam:peer-joined', async (ev: any) => {
			if (ev?.role === 'receiver') {
				viewerJoined = true;
				if (!localStream) await startLocalCamera();
				if (localStream) await startPeerNegotiation();
			}
		});
		socket.on('droidcam:peer-left', (ev: any) => {
			if (ev?.role === 'receiver') {
				viewerJoined = false;
				connectionState.value = 'waiting_viewer';
				pc?.close();
				pc = null;
			}
		});
		socket.on('droidcam:signal', async (msg: any) => {
			if (msg.type === 'answer' && msg.data && pc?.signalingState === 'have-local-offer') {
				await pc.setRemoteDescription(new RTCSessionDescription(msg.data));
				for (const c of pendingCandidates) {
					await pc.addIceCandidate(new RTCIceCandidate(c));
				}
				pendingCandidates = [];
			} else if (msg.type === 'ice-candidate' && msg.data && pc) {
				if (pc.remoteDescription) {
					await pc.addIceCandidate(new RTCIceCandidate(msg.data));
				} else {
					pendingCandidates.push(msg.data);
				}
			} else if (msg.type === 'renegotiate') {
				viewerJoined = true;
				if (!localStream) await startLocalCamera();
				if (localStream) await startPeerNegotiation();
			}
		});

		document.addEventListener('visibilitychange', () => {
			if (!document.hidden && wakeLockDesired.value) {
				requestWakeLock();
			}
		});

		await startLocalCamera();
	});

	onUnmounted(() => {
		ai.stopAiLoop();
		socket?.emit('droidcam:leave');
		socket?.disconnect();
		pc?.close();
		localStream?.getTracks().forEach((t) => t.stop());
		wakeLockSentinel?.release?.().catch(() => {});
	});
</script>
