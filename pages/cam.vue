<template>
	<div class="min-h-screen bg-[#070b12] text-slate-100 flex flex-col">
		<!-- Top Compact Bar -->
		<header class="sticky top-0 z-20 backdrop-blur-md bg-[#0b111d]/90 border-b border-slate-800/80 px-4 py-3">
			<div class="max-w-xl mx-auto flex items-center justify-between gap-3">
				<div class="flex items-center gap-2.5">
					<div class="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-lg shadow-emerald-500/20">
						<UIcon name="i-heroicons-video-camera" class="w-5 h-5" />
					</div>
					<div>
						<h1 class="text-sm font-bold tracking-tight text-white">DroidCam Studio — HP Sender</h1>
						<p class="text-[11px] text-slate-400">
							Socket: <span :class="socketConnected ? 'text-emerald-400' : 'text-amber-400'">{{ socketConnected ? 'Terhubung' : 'Menghubungkan...' }}</span>
						</p>
					</div>
				</div>

				<div class="flex items-center gap-2">
					<span
						class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border"
						:class="statusPillClass"
					>
						<span class="w-2 h-2 rounded-full" :class="statusDotClass" />
						{{ connectionStateLabel }}
					</span>
				</div>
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
					Browser HP memblokir kamera di alamat HTTP non-localhost. Buka alamat ini via <strong>HTTPS</strong> (atau tunnel HTTPS) agar sensor kamera HP dapat diakses.
				</p>
			</div>

			<!-- Room Pairing Card -->
			<section class="bg-[#0f172a] border border-slate-800 rounded-2xl p-4 space-y-3 shadow-xl">
				<div class="flex items-center justify-between">
					<label class="text-xs font-semibold text-slate-300">Room ID / PIN 6-Digit</label>
					<span v-if="isJoined" class="text-[11px] font-mono text-emerald-400">Room {{ roomIdInput }} Aktif</span>
				</div>
				<div class="flex gap-2">
					<input
						v-model="roomIdInput"
						type="text"
						maxlength="8"
						placeholder="PIN 6-Digit (mis: 482910)"
						:disabled="isJoined"
						class="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white placeholder-slate-500 font-mono text-base tracking-[0.2em] uppercase focus:outline-none focus:border-emerald-500 disabled:opacity-60"
					/>
					<button
						v-if="!isJoined"
						type="button"
						:disabled="connecting"
						class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] disabled:opacity-50 text-white font-bold text-xs transition-all whitespace-nowrap shadow-lg shadow-emerald-600/20"
						@click="connectToRoom"
					>
						{{ connecting ? 'Menghubungkan...' : 'Hubungkan' }}
					</button>
					<button
						v-else
						type="button"
						class="px-4 py-2.5 rounded-xl bg-red-600/90 hover:bg-red-500 text-white font-bold text-xs transition-all whitespace-nowrap"
						@click="disconnectFromRoom"
					>
						Putuskan
					</button>
				</div>
				<div v-if="isJoined" class="flex items-center justify-between text-[11px] text-slate-400 pt-1">
					<span>{{ actualResolutionText || 'Menunggu inisialisasi kamera...' }}</span>
					<button
						type="button"
						class="text-emerald-400 hover:underline font-semibold"
						@click="startPeerNegotiation"
					>
						Kirim Ulang Stream
					</button>
				</div>
			</section>

			<!-- Viewfinder Preview -->
			<section class="relative rounded-2xl overflow-hidden bg-black border border-slate-800 aspect-video shadow-2xl flex items-center justify-center">
				<video
					ref="localVideoRef"
					autoplay
					muted
					playsinline
					class="w-full h-full object-contain"
					:class="facingMode === 'user' ? '-scale-x-100' : ''"
				/>

				<!-- Empty state -->
				<div
					v-if="!hasLocalStream"
					class="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center text-center p-6 gap-3"
				>
					<div class="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-400">
						<UIcon name="i-heroicons-camera" class="w-7 h-7" />
					</div>
					<p class="text-xs text-slate-400 max-w-xs">
						Aktifkan kamera lokal atau langsung tekan <strong>Hubungkan</strong> untuk mulai streaming ke Monitor PC.
					</p>
					<button
						type="button"
						class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold border border-slate-700"
						@click="startLocalCamera"
					>
						Aktifkan Preview Kamera
					</button>
				</div>

				<!-- Floating Telemetry Pill -->
				<div
					v-if="hasLocalStream"
					class="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between px-3 py-1.5 rounded-xl bg-black/65 backdrop-blur-md border border-white/10 text-[11px] font-mono"
				>
					<span class="text-emerald-400 font-semibold">{{ actualResolutionText }}</span>
					<span class="text-slate-300">Wake Lock: {{ wakeLockActive ? 'ON' : 'OFF' }}</span>
				</div>
			</section>

			<!-- Quick Toggle Pills -->
			<section class="grid grid-cols-4 gap-2">
				<button
					type="button"
					class="py-2.5 px-2 rounded-xl border text-[11px] font-semibold flex flex-col items-center gap-1 transition-all"
					:class="hasLocalStream ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-[#0f172a] border-slate-800 text-slate-300'"
					@click="startLocalCamera"
				>
					<UIcon name="i-heroicons-arrow-path" class="w-4 h-4" />
					<span>{{ hasLocalStream ? 'Refresh' : 'Kamera' }}</span>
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
	import { io, type Socket } from 'socket.io-client';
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
	useHead({ title: 'DroidCam Sender (/cam)' });

	const route = useRoute();
	const toast = useToast();

	const localVideoRef = ref<HTMLVideoElement | null>(null);
	const isSecureContextOk = ref(true);
	const socketConnected = ref(false);
	const roomIdInput = ref(String(route.query.room || '').toUpperCase());
	const isJoined = ref(false);
	const connecting = ref(false);
	const hasLocalStream = ref(false);
	const connectionState = ref<'idle' | 'waiting_viewer' | 'connecting' | 'connected' | 'reconnecting'>('idle');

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

	let localStream: MediaStream | null = null;
	let socket: Socket | null = null;
	let pc: RTCPeerConnection | null = null;
	let iceServersCache: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
	let wakeLockSentinel: any = null;
	let pendingCandidates: RTCIceCandidateInit[] = [];

	const statusPillClass = computed(() => {
		if (connectionState.value === 'connected') return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300';
		if (connectionState.value === 'reconnecting' || connectionState.value === 'connecting') return 'bg-amber-500/15 border-amber-500/40 text-amber-300';
		if (connectionState.value === 'waiting_viewer') return 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300';
		return 'bg-slate-800 border-slate-700 text-slate-300';
	});

	const statusDotClass = computed(() => {
		if (connectionState.value === 'connected') return 'bg-emerald-400 animate-pulse';
		if (connectionState.value === 'reconnecting' || connectionState.value === 'connecting') return 'bg-amber-400 animate-ping';
		if (connectionState.value === 'waiting_viewer') return 'bg-cyan-400';
		return 'bg-slate-400';
	});

	const connectionStateLabel = computed(() => {
		switch (connectionState.value) {
			case 'connected':
				return 'LIVE STREAMING';
			case 'waiting_viewer':
				return 'MENUNGGU PC';
			case 'connecting':
				return 'MENGHUBUNGKAN';
			case 'reconnecting':
				return 'RECONNECTING';
			default:
				return 'SIAP';
		}
	});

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
			toast.add({
				title: `Sensor fallback ke ${usedPreset.toUpperCase()}`,
				color: 'amber',
			});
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
					roomId: roomIdInput.value,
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
					if (isJoined.value) startPeerNegotiation();
				}, 1500);
			}
		};

		const offer = await pc.createOffer();
		await pc.setLocalDescription(offer);
		await applySenderAdaptiveBitrate(pc, targetResolution.value, Number(targetFps.value) === 60 ? 60 : 30);

		socket.emit('droidcam:signal', {
			roomId: roomIdInput.value,
			targetRole: 'receiver',
			type: 'offer',
			data: pc.localDescription,
		});
	}

	function ensureSocketConnected(): Promise<Socket> {
		if (socket?.connected) return Promise.resolve(socket);
		return new Promise((resolve, reject) => {
			if (!socket) {
				// CRITICAL: polling first so Vite/Nuxt dev proxy upgrades cleanly
				socket = io({ transports: ['polling', 'websocket'] });
				socket.on('connect', () => {
					socketConnected.value = true;
					if (isJoined.value && roomIdInput.value) {
						socket?.emit('droidcam:join', { roomId: roomIdInput.value, role: 'sender' });
					}
				});
				socket.on('disconnect', () => {
					socketConnected.value = false;
				});
				socket.on('droidcam:peer-joined', (ev: any) => {
					if (ev?.role === 'receiver') startPeerNegotiation();
				});
				socket.on('droidcam:peer-left', (ev: any) => {
					if (ev?.role === 'receiver') {
						connectionState.value = 'waiting_viewer';
						pc?.close();
						pc = null;
					}
				});
				socket.on('droidcam:signal', async (msg: any) => {
					if (!pc) return;
					if (msg.type === 'answer' && msg.data && pc.signalingState === 'have-local-offer') {
						await pc.setRemoteDescription(new RTCSessionDescription(msg.data));
						for (const c of pendingCandidates) {
							await pc.addIceCandidate(new RTCIceCandidate(c));
						}
						pendingCandidates = [];
					} else if (msg.type === 'ice-candidate' && msg.data) {
						if (pc.remoteDescription) {
							await pc.addIceCandidate(new RTCIceCandidate(msg.data));
						} else {
							pendingCandidates.push(msg.data);
						}
					} else if (msg.type === 'renegotiate') {
						await startPeerNegotiation();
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

	async function connectToRoom() {
		if (!roomIdInput.value.trim()) {
			toast.add({ title: 'Masukkan Room ID 6-digit dari layar PC', color: 'amber' });
			return;
		}
		connecting.value = true;
		try {
			if (!localStream) {
				const s = await startLocalCamera();
				if (!s) return;
			}

			try {
				const iceRes: any = await $fetch('/api/droidcam/ice-config');
				if (iceRes?.data?.iceServers) {
					iceServersCache = iceRes.data.iceServers;
				}
			} catch {
				// Use default STUN
			}

			const s = await ensureSocketConnected();
			s.emit(
				'droidcam:join',
				{ roomId: roomIdInput.value, role: 'sender' },
				(ack: any) => {
					if (!ack?.ok) {
						toast.add({
							title: 'Gagal bergabung ke Room',
							description: ack?.message || 'Room penuh atau tidak valid',
							color: 'red',
						});
						return;
					}
					roomIdInput.value = ack.roomId;
					isJoined.value = true;
					if (ack.peerReady) {
						startPeerNegotiation();
					} else {
						connectionState.value = 'waiting_viewer';
					}
				},
			);
		} catch (err: any) {
			toast.add({ title: 'Gagal terhubung ke server signaling', description: err?.message, color: 'red' });
		} finally {
			connecting.value = false;
		}
	}

	function disconnectFromRoom() {
		socket?.emit('droidcam:leave');
		pc?.close();
		pc = null;
		isJoined.value = false;
		connectionState.value = 'idle';
	}

	onMounted(() => {
		isSecureContextOk.value = window.isSecureContext;
		ensureSocketConnected().catch(() => {});
		document.addEventListener('visibilitychange', () => {
			if (!document.hidden && wakeLockDesired.value) {
				requestWakeLock();
			}
		});
		if (roomIdInput.value) {
			connectToRoom();
		}
	});

	onUnmounted(() => {
		disconnectFromRoom();
		socket?.disconnect();
		localStream?.getTracks().forEach((t) => t.stop());
		wakeLockSentinel?.release?.().catch(() => {});
	});
</script>
