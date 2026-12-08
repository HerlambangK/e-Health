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
							DroidCam Studio — Monitor PC Receiver
						</h1>
						<p class="text-xs text-slate-400">
							Pindai QR Code atau masukkan PIN 6-digit di browser HP (<code class="text-emerald-400">/cam</code>).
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
					<button
						type="button"
						class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 inline-flex items-center gap-1.5"
						@click="regenerateRoom"
					>
						<UIcon name="i-heroicons-arrow-path" class="w-3.5 h-3.5" />
						Room Baru
					</button>
				</div>
			</header>

			<!-- Main Stage + Pairing Sidebar -->
			<div class="grid grid-cols-1 lg:grid-cols-4 gap-5">
				<!-- Video Monitor (3 Cols) -->
				<div class="lg:col-span-3 space-y-3">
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

						<!-- Waiting Overlay -->
						<div
							v-if="!hasRemoteStream"
							class="absolute inset-0 flex flex-col items-center justify-center text-center p-6 bg-[#080d17]/90 space-y-3"
						>
							<div class="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
								<UIcon name="i-heroicons-device-phone-mobile" class="w-8 h-8 animate-pulse" />
							</div>
							<p class="text-sm font-semibold text-white">
								Menunggu Kamera HP Terhubung ke Room <span class="font-mono text-emerald-400">{{ roomId }}</span>
							</p>
							<p class="text-xs text-slate-400 max-w-md break-all">
								URL Pairing HP: <code class="text-emerald-300">{{ senderJoinUrl }}</code>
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

					<!-- Receiver Controls Bar -->
					<div class="bg-[#0f172a] border border-slate-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
						<div class="flex flex-wrap items-center gap-2">
							<button
								type="button"
								class="px-3 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-all"
								:class="isMirrored ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'"
								@click="isMirrored = !isMirrored"
							>
								<UIcon name="i-heroicons-arrows-right-left" class="w-4 h-4" />
								Mirror: {{ isMirrored ? 'ON' : 'OFF' }}
							</button>

							<button
								type="button"
								class="px-3 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-all"
								:class="!isMuted ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300' : 'bg-amber-500/15 border-amber-500/40 text-amber-300'"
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
								<option value="lan_only">LAN Direct Only (Tanpa Internet)</option>
								<option value="turn_relay">Internet TURN Relay</option>
							</select>
						</div>
					</div>
				</div>

				<!-- Pairing QR & Diagnostics Panel (1 Col) -->
				<aside class="space-y-4">
					<div class="bg-[#0f172a] border border-slate-800 rounded-2xl p-4 space-y-3 text-center shadow-xl">
						<p class="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">Room ID / PIN Pairing</p>
						<p class="text-3xl font-mono font-extrabold tracking-[0.22em] text-emerald-400">
							{{ roomId }}
						</p>

						<div v-if="qrDataUrl" class="bg-white p-3 rounded-2xl inline-block mx-auto shadow-inner">
							<img :src="qrDataUrl" alt="QR Code Pairing DroidCam" class="w-44 h-44" />
						</div>

						<!-- Editable Base URL so localhost users can switch QR to LAN/HTTPS IP -->
						<div class="text-left space-y-1.5 pt-1">
							<label class="text-[11px] text-slate-400 block">
								Base URL untuk Scan HP (disarankan HTTPS/IP LAN):
							</label>
							<input
								v-model="qrBaseOrigin"
								type="text"
								class="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 font-mono text-[11px] focus:outline-none focus:border-emerald-500"
								@input="updateQrCode"
							/>
							<div v-if="detectedLanIps.length" class="flex flex-wrap gap-1 pt-0.5">
								<button
									v-for="ip in detectedLanIps"
									:key="ip"
									type="button"
									class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-emerald-300 border border-slate-700"
									@click="useLanIpForQr(ip)"
								>
									Pakai IP {{ ip }}
								</button>
							</div>
						</div>

						<button
							type="button"
							class="w-full py-2 px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
							@click="copySenderUrl"
						>
							<UIcon name="i-heroicons-clipboard" class="w-4 h-4" />
							Salin Link /cam HP
						</button>
					</div>

					<div class="bg-[#0f172a] border border-slate-800 rounded-2xl p-4 space-y-2.5 text-xs">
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
	import QRCode from 'qrcode';
	import { io, type Socket } from 'socket.io-client';
	import {
		applyHardwareCodecPreference,
		buildIceConfiguration,
		type NetworkMode,
	} from '~/utils/droidcam-webrtc';

	definePageMeta({ layout: false });
	useHead({ title: 'DroidCam Monitor (/view)' });

	const toast = useToast();

	const stageContainerRef = ref<HTMLElement | null>(null);
	const remoteVideoRef = ref<HTMLVideoElement | null>(null);

	const roomId = ref(String(Math.floor(100000 + Math.random() * 900000)));
	const qrBaseOrigin = ref('');
	const detectedLanIps = ref<string[]>([]);
	const qrDataUrl = ref('');
	const socketConnected = ref(false);
	const hasRemoteStream = ref(false);
	const isMirrored = ref(false);
	const isMuted = ref(true);
	const networkMode = ref<NetworkMode>('dual_auto');
	const connStatus = ref<'waiting' | 'negotiating' | 'connected' | 'reconnecting'>('waiting');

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

	const senderJoinUrl = computed(() => {
		const base = (qrBaseOrigin.value || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
		return `${base}/cam?room=${roomId.value}`;
	});

	const statusPillClass = computed(() => {
		if (connStatus.value === 'connected') return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300';
		if (connStatus.value === 'reconnecting' || connStatus.value === 'negotiating') return 'bg-amber-500/15 border-amber-500/40 text-amber-300';
		return 'bg-slate-800 border-slate-700 text-slate-300';
	});

	const statusDotClass = computed(() => {
		if (connStatus.value === 'connected') return 'bg-emerald-400 animate-pulse';
		if (connStatus.value === 'reconnecting' || connStatus.value === 'negotiating') return 'bg-amber-400 animate-ping';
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
			default:
				return 'MENUNGGU HP';
		}
	});

	async function updateQrCode() {
		try {
			qrDataUrl.value = await QRCode.toDataURL(senderJoinUrl.value, {
				width: 220,
				margin: 1,
			});
		} catch {
			qrDataUrl.value = '';
		}
	}

	function useLanIpForQr(ip: string) {
		const proto = typeof window !== 'undefined' ? window.location.protocol : 'https:';
		const port = typeof window !== 'undefined' && window.location.port ? `:${window.location.port}` : '';
		qrBaseOrigin.value = `${proto}//${ip}${port}`;
		updateQrCode();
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
					roomId: roomId.value,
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

	function joinReceiverRoom() {
		if (!socket?.connected) return;
		socket.emit(
			'droidcam:join',
			{ roomId: roomId.value, role: 'receiver' },
			(ack: any) => {
				if (!ack?.ok) {
					toast.add({ title: 'Room penuh / gagal', description: ack?.message, color: 'red' });
					return;
				}
				connStatus.value = ack.peerReady ? 'negotiating' : 'waiting';
			},
		);
	}

	function regenerateRoom() {
		socket?.emit('droidcam:leave');
		pc?.close();
		pc = null;
		hasRemoteStream.value = false;
		connStatus.value = 'waiting';
		roomId.value = String(Math.floor(100000 + Math.random() * 900000));
		updateQrCode();
		joinReceiverRoom();
	}

	function requestRenegotiation() {
		socket?.emit('droidcam:signal', {
			roomId: roomId.value,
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
		if (isMirrored.value) {
			ctx.translate(canvas.width, 0);
			ctx.scale(-1, 1);
		}
		ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
		const a = document.createElement('a');
		a.href = canvas.toDataURL('image/png');
		a.download = `droidcam-snapshot-${roomId.value}-${Date.now()}.png`;
		a.click();
	}

	async function copySenderUrl() {
		try {
			await navigator.clipboard.writeText(senderJoinUrl.value);
			toast.add({ title: 'Link /cam berhasil disalin', color: 'emerald' });
		} catch {
			toast.add({ title: senderJoinUrl.value, color: 'gray' });
		}
	}

	onMounted(async () => {
		qrBaseOrigin.value = window.location.origin;
		try {
			const iceRes: any = await $fetch('/api/droidcam/ice-config');
			if (iceRes?.data?.iceServers) {
				iceServersCache = iceRes.data.iceServers;
			}
			if (Array.isArray(iceRes?.data?.lanIps) && iceRes.data.lanIps.length > 0) {
				detectedLanIps.value = iceRes.data.lanIps;
				if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
					useLanIpForQr(iceRes.data.lanIps[0]);
				}
			}
		} catch {
			// fallback default STUN
		}
		await updateQrCode();

		// CRITICAL: polling first so Vite/Nuxt dev server & reverse proxies upgrade reliably
		socket = io({ transports: ['polling', 'websocket'] });
		socket.on('connect', () => {
			socketConnected.value = true;
			joinReceiverRoom();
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
					roomId: roomId.value,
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

		statsTimer = setInterval(collectWebrtcStats, 1000);
	});

	onUnmounted(() => {
		if (statsTimer) clearInterval(statsTimer);
		socket?.emit('droidcam:leave');
		socket?.disconnect();
		pc?.close();
	});
</script>
