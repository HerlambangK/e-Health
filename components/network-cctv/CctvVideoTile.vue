<template>
	<div
		ref="tileContainer"
		class="group relative flex flex-col rounded-xl overflow-hidden bg-gray-950 border border-gray-800 shadow-sm transition-all"
		:class="isFullscreen ? 'fixed inset-0 z-50 rounded-none' : 'min-h-[240px]'"
	>
		<!-- Top Overlay Bar -->
		<div
			class="flex items-center justify-between gap-2 px-3 py-2 bg-gray-900/90 border-b border-gray-800 text-white z-10"
		>
			<div class="min-w-0 flex items-center gap-2">
				<span
					class="w-2.5 h-2.5 rounded-full shrink-0"
					:class="statusDotClass"
				></span>
				<div class="min-w-0">
					<p class="text-xs font-semibold truncate">
						{{ camera.cameraName }}
					</p>
					<p class="text-[10px] font-mono text-gray-400 truncate">
						{{ camera.ipAddress }} • {{ activeModeLabel }}
					</p>
				</div>
			</div>

			<div class="flex items-center gap-1 shrink-0">
				<span class="hidden sm:inline-block text-[10px] font-mono text-gray-400 mr-1">
					{{ currentTime }}
				</span>
				<UTooltip text="Refresh Stream">
					<UButton
						icon="i-heroicons-arrow-path"
						size="2xs"
						color="gray"
						variant="ghost"
						class="text-gray-300 hover:text-white"
						:loading="streamState === 'connecting'"
						@click="startStream"
					/>
				</UTooltip>
				<UTooltip text="Detail & Konfigurasi Kamera">
					<UButton
						:to="`/network-cctv/cameras/${camera._id}`"
						icon="i-heroicons-cog-6-tooth"
						size="2xs"
						color="gray"
						variant="ghost"
						class="text-gray-300 hover:text-white"
					/>
				</UTooltip>
				<UTooltip :text="isFullscreen ? 'Keluar Fullscreen' : 'Fullscreen'">
					<UButton
						:icon="
							isFullscreen
								? 'i-heroicons-arrows-pointing-in'
								: 'i-heroicons-arrows-pointing-out'
						"
						size="2xs"
						color="gray"
						variant="ghost"
						class="text-gray-300 hover:text-white"
						@click="toggleFullscreen"
					/>
				</UTooltip>
			</div>
		</div>

		<!-- Video Viewport -->
		<div class="relative flex-1 bg-black flex items-center justify-center min-h-[200px]">
			<!-- WebRTC / HLS Video Element -->
			<video
				v-show="streamState === 'playing' && (streamMode === 'webrtc' || streamMode === 'hls')"
				ref="videoEl"
				autoplay
				muted
				playsinline
				class="w-full h-full object-contain max-h-full"
			></video>

			<!-- Direct HTTP MJPEG Image Stream -->
			<img
				v-if="streamState === 'playing' && streamMode === 'mjpeg_proxy' && mjpegSrc"
				:src="mjpegSrc"
				:alt="camera.cameraName"
				class="w-full h-full object-contain max-h-full"
				@error="handleMjpegError"
			/>

			<!-- Connecting / Loading Overlay -->
			<div
				v-if="streamState === 'connecting'"
				class="flex flex-col items-center justify-center text-center p-4 space-y-2"
			>
				<UIcon
					name="i-heroicons-arrow-path"
					class="w-7 h-7 text-amber-400 animate-spin"
				/>
				<p class="text-xs font-medium text-amber-300">
					Menghubungkan stream kamera...
				</p>
				<p class="text-[11px] font-mono text-gray-500">
					{{ camera.ipAddress }}:{{ camera.port || 554 }}
				</p>
			</div>

			<!-- Error / Offline / RTSP Closed Overlay -->
			<div
				v-else-if="streamState === 'error' || camera.status === 'offline'"
				class="flex flex-col items-center justify-center text-center p-5 space-y-2.5 max-w-md"
			>
				<div
					class="w-10 h-10 rounded-full flex items-center justify-center border"
					:class="
						errorCode === 'credentials_required' ||
						errorCode === 'authentication_failed' ||
						errorCode === 'gateway_not_installed'
							? 'bg-amber-950/70 border-amber-700/60 text-amber-400'
							: errorCode === 'rtsp_disabled_on_camera'
								? 'bg-amber-950/70 border-amber-700/60 text-amber-400'
								: 'bg-rose-950/70 border-rose-800/60 text-rose-400'
					"
				>
					<UIcon name="i-heroicons-video-camera-slash" class="w-5 h-5" />
				</div>
				<div>
					<p
						class="text-xs font-semibold"
						:class="
							errorCode === 'rtsp_disabled_on_camera' ||
							errorCode === 'credentials_required' ||
							errorCode === 'authentication_failed' ||
							errorCode === 'gateway_not_installed'
								? 'text-amber-300'
								: 'text-rose-300'
						"
					>
						{{ errorTitle }}
					</p>
					<p class="text-[11px] text-gray-300 mt-1 leading-relaxed">
						{{ errorMessage || 'Periksa koneksi jaringan kamera, kredensial RTSP, atau status gateway.' }}
					</p>
					<ul
						v-if="guidanceList.length"
						class="mt-2 text-left text-[10px] text-gray-400 space-y-1 bg-gray-900/90 p-2.5 rounded-lg border border-gray-800"
					>
						<li v-for="(step, idx) in guidanceList" :key="idx">• {{ step }}</li>
					</ul>
				</div>
				<div class="flex items-center gap-2">
					<UButton
						size="2xs"
						color="gray"
						variant="soft"
						icon="i-heroicons-arrow-path"
						@click="startStream"
					>
						Coba Lagi
					</UButton>
					<UButton
						:to="`/network-cctv/cameras/${camera._id}`"
						size="2xs"
						color="primary"
						variant="soft"
					>
						Konfigurasi Kredensial &amp; Port
					</UButton>
				</div>
			</div>

			<!-- Bottom Timestamp Watermark on Video -->
			<div
				v-if="streamState === 'playing'"
				class="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/60 backdrop-blur-sm text-[10px] font-mono text-gray-200 pointer-events-none"
			>
				LIVE • {{ currentTime }} • {{ camera.resolution || camera.protocol?.toUpperCase() }}
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
	import Hls from 'hls.js';

	interface Props {
		camera: any;
	}

	const props = defineProps<Props>();

	const tileContainer = ref<HTMLElement | null>(null);
	const videoEl = ref<HTMLVideoElement | null>(null);

	const streamState = ref<'idle' | 'connecting' | 'playing' | 'error'>('idle');
	const streamMode = ref<'webrtc' | 'hls' | 'mjpeg_proxy' | 'unavailable'>('webrtc');
	const errorCode = ref('');
	const errorMessage = ref('');
	const guidanceList = ref<string[]>([]);
	const mjpegSrc = ref('');
	const isFullscreen = ref(false);
	const currentTime = ref('');

	let peerConn: RTCPeerConnection | null = null;
	let hlsInstance: Hls | null = null;
	let clockTimer: ReturnType<typeof setInterval> | null = null;

	const errorTitle = computed(() => {
		if (errorCode.value === 'rtsp_disabled_on_camera') {
			return 'Kamera Online di LAN, Port RTSP (554) Belum Aktif';
		}
		if (errorCode.value === 'credentials_required') {
			return 'Kredensial Kamera Belum Diterima';
		}
		if (errorCode.value === 'gateway_not_installed') {
			return 'Gateway Streaming Belum Tersedia di Server';
		}
		if (errorCode.value === 'gateway_error') {
			return 'Gateway Gagal Menarik Stream Kamera';
		}
		if (props.camera.status === 'offline') {
			return 'Kamera Offline / Tidak Merespons';
		}
		return 'Stream Video Tidak Tersedia';
	});

	const statusDotClass = computed(() => {
		if (streamState.value === 'connecting') return 'bg-amber-400 animate-ping';
		if (streamState.value === 'playing') return 'bg-emerald-500';
		if (errorCode.value === 'rtsp_disabled_on_camera') return 'bg-amber-500';
		if (props.camera.status === 'offline' || streamState.value === 'error') {
			return 'bg-rose-500';
		}
		if (props.camera.status === 'online') return 'bg-emerald-500';
		return 'bg-gray-400';
	});

	const activeModeLabel = computed(() => {
		if (streamState.value === 'playing') {
			if (streamMode.value === 'webrtc') return 'WebRTC Live';
			if (streamMode.value === 'hls') return 'HLS Live';
			if (streamMode.value === 'mjpeg_proxy') return 'HTTP MJPEG';
		}
		return (props.camera.protocol || 'RTSP').toUpperCase();
	});

	function cleanupConnections() {
		if (peerConn) {
			peerConn.close();
			peerConn = null;
		}
		if (hlsInstance) {
			hlsInstance.destroy();
			hlsInstance = null;
		}
		mjpegSrc.value = '';
		if (videoEl.value) {
			videoEl.value.srcObject = null;
			videoEl.value.removeAttribute('src');
		}
	}

	function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 1200) {
		return new Promise<void>((resolve) => {
			if (pc.iceGatheringState === 'complete') {
				resolve();
				return;
			}
			const timer = setTimeout(() => {
				pc.removeEventListener('icegatheringstatechange', onChange);
				resolve();
			}, timeoutMs);
			const onChange = () => {
				if (pc.iceGatheringState === 'complete') {
					clearTimeout(timer);
					pc.removeEventListener('icegatheringstatechange', onChange);
					resolve();
				}
			};
			pc.addEventListener('icegatheringstatechange', onChange);
		});
	}

	async function startWebRtcWhep(whepUrl: string) {
		const pc = new RTCPeerConnection({
			iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
		});
		peerConn = pc;
		pc.addTransceiver('video', { direction: 'recvonly' });
		pc.addTransceiver('audio', { direction: 'recvonly' });

		pc.ontrack = (evt) => {
			if (videoEl.value && evt.streams[0]) {
				videoEl.value.srcObject = evt.streams[0];
				videoEl.value.play().catch(() => {});
				streamState.value = 'playing';
			}
		};

		pc.onconnectionstatechange = () => {
			if (pc.connectionState === 'failed') {
				streamState.value = 'error';
				errorMessage.value = 'Koneksi WebRTC gagal menerima track video dari kamera. Cek kredensial RTSP atau stream path.';
			}
		};

		const offer = await pc.createOffer();
		await pc.setLocalDescription(offer);
		await waitForIceGathering(pc, 1200);

		const res = await fetch(whepUrl, {
			method: 'POST',
			headers: { 'Content-Type': 'application/sdp' },
			body: pc.localDescription?.sdp || offer.sdp,
		});

		if (!res.ok) {
			const txt = await res.text().catch(() => '');
			throw new Error(
				`Gateway WebRTC belum menerima stream dari kamera (HTTP ${res.status}). Periksa username, password/verification code, dan RTSP path. ${txt.slice(0, 120)}`,
			);
		}

		const answerSdp = await res.text();
		await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
	}

	function startHlsPlayback(playlistUrl: string) {
		if (!videoEl.value) return;
		const fullUrl = `${playlistUrl}?t=${Date.now()}`;

		if (Hls.isSupported()) {
			const hls = new Hls({
				lowLatencyMode: true,
				liveSyncDurationCount: 2,
			});
			hlsInstance = hls;
			hls.loadSource(fullUrl);
			hls.attachMedia(videoEl.value);
			hls.on(Hls.Events.MANIFEST_PARSED, () => {
				videoEl.value?.play().catch(() => {});
				streamState.value = 'playing';
			});
			hls.on(Hls.Events.ERROR, (_evt, data) => {
				if (data.fatal) {
					streamState.value = 'error';
					errorMessage.value = `HLS playback gagal (${data.details}).`;
				}
			});
		} else if (videoEl.value.canPlayType('application/vnd.apple.mpegurl')) {
			videoEl.value.src = fullUrl;
			videoEl.value
				.play()
				.then(() => {
					streamState.value = 'playing';
				})
				.catch((e) => {
					streamState.value = 'error';
					errorMessage.value = `Browser gagal memutar HLS: ${e?.message || 'Playback error'}`;
				});
		} else {
			streamState.value = 'error';
			errorMessage.value = 'Browser tidak mendukung MSE/HLS.';
		}
	}

	async function startStream() {
		cleanupConnections();
		errorCode.value = '';
		errorMessage.value = '';
		guidanceList.value = [];

		streamState.value = 'connecting';

		try {
			const res: any = await $fetch(`/api/cctv/cameras/${props.camera._id}/stream`);
			const info = res?.data;
			if (!info) {
				throw new Error('Respons gateway stream kosong');
			}

			streamMode.value = info.mode;
			if (info.mode === 'webrtc' && info.whepUrl) {
				await startWebRtcWhep(info.whepUrl);
			} else if (info.mode === 'hls' && (info.playlistUrl || info.streamUrl)) {
				startHlsPlayback(info.playlistUrl || info.streamUrl);
			} else if (info.mode === 'mjpeg_proxy' && info.streamUrl) {
				mjpegSrc.value = `${info.streamUrl}?t=${Date.now()}`;
				streamState.value = 'playing';
			} else {
				streamState.value = 'error';
				errorCode.value = info.errorCode || 'unavailable';
				errorMessage.value =
					info.message ||
					'Stream kamera tidak tersedia.';
				guidanceList.value = Array.isArray(info.guidance) ? info.guidance : [];
			}
		} catch (err: any) {
			streamState.value = 'error';
			errorMessage.value =
				err?.data?.error?.message ||
				err?.message ||
				'Gagal membuka stream kamera.';
		}
	}

	function handleMjpegError() {
		streamState.value = 'error';
		errorMessage.value = 'Gagal menerima stream MJPEG dari kamera.';
	}

	async function toggleFullscreen() {
		if (!tileContainer.value) return;
		if (!document.fullscreenElement) {
			await tileContainer.value.requestFullscreen?.();
		} else {
			await document.exitFullscreen?.();
		}
	}

	function handleFullscreenChange() {
		isFullscreen.value = document.fullscreenElement === tileContainer.value;
	}

	onMounted(() => {
		clockTimer = setInterval(() => {
			currentTime.value = new Date().toLocaleTimeString('id-ID', {
				hour12: false,
			});
		}, 1000);
		document.addEventListener('fullscreenchange', handleFullscreenChange);
		startStream();
	});

	onUnmounted(() => {
		if (clockTimer) clearInterval(clockTimer);
		document.removeEventListener('fullscreenchange', handleFullscreenChange);
		cleanupConnections();
	});
</script>
