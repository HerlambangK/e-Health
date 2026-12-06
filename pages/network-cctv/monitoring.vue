<template>
	<div class="p-3 sm:p-5 max-w-[1600px] mx-auto space-y-4">
		<!-- Header Toolbar -->
		<div
			class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-gray-200 dark:border-gray-800"
		>
			<div class="flex items-center gap-3">
				<UButton
					to="/network-cctv"
					icon="i-heroicons-arrow-left"
					color="gray"
					variant="ghost"
					size="sm"
				/>
				<div
					class="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800/60"
				>
					<UIcon name="i-heroicons-video-camera" class="w-6 h-6" />
				</div>
				<div>
					<h1 class="text-xl font-bold text-gray-900 dark:text-white">
						CCTV Live Monitoring Wall
					</h1>
					<p class="text-xs text-gray-500 dark:text-gray-400">
						Pantau seluruh kamera terotorisasi dalam satu layar • {{ filteredCameras.length }} kamera aktif
					</p>
				</div>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<!-- Search -->
				<UInput
					v-model="search"
					icon="i-heroicons-magnifying-glass"
					placeholder="Cari kamera / IP / lokasi..."
					size="sm"
					class="w-52"
				/>

				<!-- Status Filter -->
				<USelect
					v-model="statusFilter"
					:options="[
						{ label: 'Semua Status', value: 'all' },
						{ label: 'Online', value: 'online' },
						{ label: 'Offline', value: 'offline' },
					]"
					size="sm"
					class="w-36"
				/>

				<!-- Adaptive Grid Layout Selector: Auto, 1, 2, 4, 9, 16 -->
				<div
					class="inline-flex items-center rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-0.5"
				>
					<button
						v-for="opt in [
							{ label: 'Auto', value: 'auto' },
							{ label: '1', value: 1 },
							{ label: '2', value: 2 },
							{ label: '2x2', value: 4 },
							{ label: '3x3', value: 9 },
							{ label: '4x4', value: 16 },
						]"
						:key="String(opt.value)"
						type="button"
						class="px-2.5 py-1 text-xs font-semibold rounded-md transition-colors"
						:class="
							gridCount === opt.value
								? 'bg-emerald-600 text-white shadow-sm'
								: 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
						"
						@click="() => { gridCount = opt.value; wallPage = 1; }"
					>
						{{ opt.label }}
					</button>
				</div>

				<UButton
					icon="i-heroicons-arrow-path"
					color="gray"
					variant="soft"
					size="sm"
					:loading="refreshing"
					@click="refreshStatuses"
				>
					Cek Status
				</UButton>
			</div>
		</div>

		<!-- Gateway Readiness Notice -->
		<div
			v-if="gatewayCaps && gatewayCaps.preferredMode === 'direct_http_or_agent'"
			class="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex items-start gap-3 text-xs"
		>
			<UIcon
				name="i-heroicons-exclamation-triangle"
				class="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
			/>
			<div class="space-y-1 text-amber-800 dark:text-amber-200">
				<p class="font-semibold">
					Streaming Gateway (MediaMTX WebRTC / FFmpeg HLS) belum terdeteksi pada host ini.
				</p>
				<p class="text-amber-700 dark:text-amber-300">
					Kamera berprotokol <code>http_mjpeg</code> dapat diputar langsung, sedangkan kamera <code>rtsp</code> memerlukan MediaMTX atau FFmpeg di server lokal untuk konversi browser-compatible WebRTC/HLS.
				</p>
			</div>
		</div>

		<!-- Loading / Empty -->
		<div v-if="loading" class="grid grid-cols-1 md:grid-cols-2 gap-4">
			<div
				v-for="i in 4"
				:key="i"
				class="h-64 rounded-xl bg-gray-200 dark:bg-gray-800 animate-pulse"
			></div>
		</div>

		<div
			v-else-if="displayedCameras.length === 0"
			class="space-y-4"
		>
			<div v-if="discoveredCandidates.length" class="grid grid-cols-1 md:grid-cols-2 gap-4">
				<div
					v-for="cand in discoveredCandidates"
					:key="cand._id || cand.ipAddress"
					class="rounded-xl bg-gray-950 border border-gray-800 p-5 text-white space-y-4"
				>
					<div class="flex items-start justify-between">
						<div>
							<h3 class="text-sm font-bold">{{ cand.modelName || cand.hostname || cand.ipAddress }}</h3>
							<p class="text-xs font-mono text-gray-400">{{ cand.ipAddress }} • {{ cand.macAddress || '-' }}</p>
						</div>
						<UBadge color="emerald" variant="subtle" size="xs">{{ cand.vendor }}</UBadge>
					</div>
					<p class="text-xs text-amber-300">
						Perangkat CCTV ini sudah terdeteksi di jaringan lokal namun belum ditambahkan ke daftar Live Monitoring.
					</p>
					<UButton to="/network-cctv" color="emerald" size="xs" icon="i-heroicons-cog-6-tooth">
						Tambahkan &amp; Konfigurasi di CCTV Discovery
					</UButton>
				</div>
			</div>

			<div
				v-else
				class="p-12 text-center bg-white dark:bg-gray-900 rounded-2xl border border-dashed border-gray-300 dark:border-gray-700 space-y-3"
			>
				<UIcon
					name="i-heroicons-video-camera-slash"
					class="w-10 h-10 text-gray-300 mx-auto"
				/>
				<div>
					<h3 class="text-sm font-semibold text-gray-900 dark:text-white">
						Tidak ada kamera CCTV untuk ditampilkan
					</h3>
					<p class="text-xs text-gray-500 mt-1">
						Tambahkan kamera melalui CCTV Discovery atau aktifkan "Monitoring Enabled" pada detail kamera.
					</p>
				</div>
				<UButton to="/network-cctv" color="primary" size="sm">
					Buka CCTV Discovery
				</UButton>
			</div>
		</div>

		<!-- CCTV Grid -->
		<div v-else class="space-y-4">
			<div class="grid gap-4" :class="gridLayoutClasses">
				<NetworkCctvVideoTile
					v-for="cam in displayedCameras"
					:key="cam._id"
					:camera="cam"
				/>
			</div>
			<div v-if="filteredCameras.length > effectivePageSize" class="flex items-center justify-between pt-2">
				<span class="text-xs text-gray-500">
					Menampilkan {{ displayedCameras.length }} dari {{ filteredCameras.length }} kamera (Halaman {{ wallPage }})
				</span>
				<UPagination
					v-model="wallPage"
					:page-count="effectivePageSize"
					:total="filteredCameras.length"
				/>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
	import NetworkCctvVideoTile from '~/components/network-cctv/CctvVideoTile.vue';
	import {
		paginateWallCameras,
		resolveAdaptiveGridCount,
		resolveGridLayoutClasses,
		type WallGridMode,
	} from '~/utils/cctv-layout';

	useHead({
		title: 'CCTV Live Monitoring - e-Health',
	});

	const toast = useToast();
	const { on, off } = useSocket();

	const loading = ref(true);
	const refreshing = ref(false);
	const cameras = ref<any[]>([]);
	const discoveredCandidates = ref<any[]>([]);
	const gatewayCaps = ref<any>(null);
	const search = ref('');
	const statusFilter = ref('all');
	const gridCount = ref<WallGridMode>('auto');
	const wallPage = ref(1);

	const effectiveGridCount = computed(() =>
		resolveAdaptiveGridCount(gridCount.value, filteredCameras.value.length),
	);

	const effectivePageSize = computed(() => effectiveGridCount.value);

	const gridLayoutClasses = computed(() =>
		resolveGridLayoutClasses(effectiveGridCount.value, false),
	);

	const filteredCameras = computed(() => {
		return cameras.value.filter((c) => {
			if (statusFilter.value !== 'all' && c.status !== statusFilter.value) {
				return false;
			}
			if (search.value.trim()) {
				const q = search.value.toLowerCase();
				const hay = `${c.cameraName} ${c.ipAddress} ${c.location || ''} ${c.manufacturer || ''}`.toLowerCase();
				return hay.includes(q);
			}
			return true;
		});
	});

	const displayedCameras = computed(() =>
		paginateWallCameras(filteredCameras.value, wallPage.value, effectivePageSize.value),
	);

	async function loadCameras() {
		loading.value = true;
		try {
			const [camRes, gwRes, candRes]: any = await Promise.all([
				$fetch('/api/cctv/cameras?monitoringOnly=true&pageSize=100'),
				$fetch('/api/cctv/gateway-status'),
				$fetch('/api/network/devices?deviceType=cctv&pageSize=50'),
			]);
			cameras.value = camRes?.data?.items || [];
			gatewayCaps.value = gwRes?.data || null;
			const regIps = new Set(cameras.value.map((c: any) => c.ipAddress));
			discoveredCandidates.value = (candRes?.data?.items || []).filter(
				(d: any) => !regIps.has(d.ipAddress),
			);
		} catch (err: any) {
			toast.add({
				title: 'Gagal memuat daftar CCTV',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			loading.value = false;
		}
	}

	async function refreshStatuses() {
		refreshing.value = true;
		try {
			await $fetch('/api/cctv/cameras/refresh-status', { method: 'POST' });
			await loadCameras();
			toast.add({
				title: 'Status diperbarui',
				description: 'Status koneksi seluruh kamera telah diperiksa',
				color: 'emerald',
			});
		} catch (err: any) {
			toast.add({
				title: 'Gagal memeriksa status',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			refreshing.value = false;
		}
	}

	function handleStatusEvent(payload: any) {
		const idx = cameras.value.findIndex((c) => c._id === payload.cameraId);
		if (idx !== -1) {
			cameras.value[idx].status = payload.status;
		}
	}

	onMounted(() => {
		loadCameras();
		on('cctv:status-update', handleStatusEvent);
	});

	onUnmounted(() => {
		off('cctv:status-update', handleStatusEvent);
	});
</script>
