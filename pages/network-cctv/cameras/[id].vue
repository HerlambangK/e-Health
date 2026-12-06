<template>
	<div class="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
		<!-- Header -->
		<div
			class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-gray-200 dark:border-gray-800"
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
					class="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 border border-emerald-100 dark:border-emerald-800/60"
				>
					<UIcon name="i-heroicons-video-camera" class="w-6 h-6" />
				</div>
				<div>
					<div class="flex items-center gap-2">
						<h1 class="text-xl font-bold text-gray-900 dark:text-white">
							{{ camera?.cameraName || 'Detail Kamera CCTV' }}
						</h1>
						<NetworkCctvStatusBadge v-if="camera" :status="camera.status" />
					</div>
					<p class="text-xs text-gray-500 font-mono mt-0.5">
						{{ camera?.ipAddress }} • {{ camera?.manufacturer }} {{ camera?.modelName }}
					</p>
				</div>
			</div>

			<div v-if="camera" class="flex flex-wrap items-center gap-2">
				<UButton
					icon="i-heroicons-signal"
					color="emerald"
					variant="soft"
					size="sm"
					:loading="testing"
					@click="testConnection"
				>
					Test Connection
				</UButton>
				<UButton
					v-if="isAdmin"
					icon="i-heroicons-trash"
					color="red"
					variant="ghost"
					size="sm"
					@click="deleteCamera"
				>
					Hapus Kamera
				</UButton>
			</div>
		</div>

		<div v-if="loading" class="p-12 text-center">
			<UIcon name="i-heroicons-arrow-path" class="w-7 h-7 animate-spin mx-auto text-emerald-500" />
		</div>

		<div v-else-if="!camera" class="p-12 text-center bg-white dark:bg-gray-900 rounded-2xl border">
			<p class="text-sm text-gray-500">Kamera tidak ditemukan.</p>
			<UButton to="/network-cctv" color="primary" size="sm" class="mt-3">Kembali</UButton>
		</div>

		<div v-else class="grid grid-cols-1 lg:grid-cols-5 gap-6">
			<!-- Left Column: Live Video Preview + Technical Specs -->
			<div class="lg:col-span-3 space-y-5">
				<NetworkCctvVideoTile v-if="camera.monitoringEnabled" :camera="camera" />
				<div
					v-else
					class="p-8 rounded-xl bg-gray-900 text-center border border-gray-800 text-gray-400 space-y-2"
				>
					<UIcon name="i-heroicons-eye-slash" class="w-8 h-8 mx-auto text-gray-500" />
					<p class="text-xs font-medium text-gray-300">
						Monitoring kamera sedang dinonaktifkan. Aktifkan monitoring di panel konfigurasi untuk melihat Live Preview.
					</p>
				</div>

				<!-- Metadata Specs Card -->
				<div
					class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-5 space-y-4"
				>
					<h3 class="text-sm font-bold text-gray-900 dark:text-white">
						Informasi Perangkat & Protokol
					</h3>

					<div class="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
						<div>
							<span class="text-gray-400">IP Address</span>
							<p class="font-mono font-semibold text-gray-900 dark:text-white mt-0.5">
								{{ camera.ipAddress }}
							</p>
						</div>
						<div>
							<span class="text-gray-400">MAC Address</span>
							<p class="font-mono font-semibold text-gray-900 dark:text-white mt-0.5">
								{{ camera.macAddress || '-' }}
							</p>
						</div>
						<div>
							<span class="text-gray-400">Vendor / Model</span>
							<p class="font-semibold text-gray-900 dark:text-white mt-0.5">
								{{ camera.manufacturer }} • {{ camera.modelName }}
							</p>
						</div>
						<div>
							<span class="text-gray-400">Firmware</span>
							<p class="font-mono text-gray-800 dark:text-gray-200 mt-0.5">
								{{ camera.firmwareVersion || '-' }}
							</p>
						</div>
						<div>
							<span class="text-gray-400">Resolusi &amp; Codec</span>
							<p class="font-mono text-gray-800 dark:text-gray-200 mt-0.5">
								{{ camera.resolution || 'Auto' }} • {{ camera.codec || 'H.264/H.265' }}
							</p>
						</div>
						<div>
							<span class="text-gray-400">Port Terdeteksi</span>
							<p class="font-mono text-gray-800 dark:text-gray-200 mt-0.5">
								{{ camera.detectedPorts?.join(', ') || camera.port }}
							</p>
						</div>
						<div>
							<span class="text-gray-400">Status Autentikasi &amp; Diagnosa</span>
							<p class="font-mono text-gray-800 dark:text-gray-200 mt-0.5">
								{{ camera.authState || '-' }} ({{ camera.diagnosticCode || 'ok' }})
							</p>
						</div>
						<div class="col-span-2 sm:col-span-3">
							<span class="text-gray-400">ONVIF Endpoint</span>
							<p class="font-mono text-gray-800 dark:text-gray-200 mt-0.5 break-all">
								{{ camera.onvifSupported ? camera.onvifEndpoint || 'Supported (UDP 3702)' : 'Tidak terdeteksi' }}
							</p>
						</div>
						<div class="col-span-2 sm:col-span-3">
							<span class="text-gray-400">Main Stream RTSP (Masked / Aman)</span>
							<p class="font-mono text-emerald-700 dark:text-emerald-400 mt-0.5 break-all">
								{{ camera.mainStreamUrlDisplay || camera.rtspDisplayUrl }}
							</p>
						</div>
						<div v-if="camera.subStreamUrlDisplay" class="col-span-2 sm:col-span-3">
							<span class="text-gray-400">Sub Stream RTSP (Low Bandwidth)</span>
							<p class="font-mono text-cyan-700 dark:text-cyan-400 mt-0.5 break-all">
								{{ camera.subStreamUrlDisplay }}
							</p>
						</div>
					</div>

					<!-- Authorized Security Assessment Findings -->
					<div
						v-if="camera.securityAssessment"
						class="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/50 space-y-2.5 text-xs"
					>
						<div class="flex items-center justify-between">
							<span class="font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
								<UIcon name="i-heroicons-shield-check" class="w-4 h-4 text-emerald-500" />
								Security Assessment Kamera
							</span>
							<NetworkCctvSecuritySeverityBadge
								:severity="camera.securityAssessment.overallSeverity"
							/>
						</div>
						<div v-for="(f, idx) in camera.securityAssessment.findings || []" :key="idx" class="p-2.5 rounded-lg bg-white dark:bg-gray-950 border border-gray-100 dark:border-gray-800 space-y-1">
							<div class="flex items-center justify-between gap-2">
								<span class="font-semibold text-gray-900 dark:text-gray-100">{{ f.title }}</span>
								<NetworkCctvSecuritySeverityBadge :severity="f.severity" />
							</div>
							<p class="text-[11px] text-gray-500">{{ f.description }}</p>
							<p class="text-[11px] text-emerald-600 dark:text-emerald-400">Mitigasi: {{ f.remediation }}</p>
						</div>
					</div>

					<!-- Last Connection Test Result -->
					<div
						v-if="camera.lastTestResult"
						class="p-3 rounded-lg border text-xs space-y-1"
						:class="
							camera.lastTestResult.success
								? 'bg-emerald-50/70 border-emerald-200 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-200'
								: 'bg-rose-50/70 border-rose-200 text-rose-800 dark:bg-rose-950/30 dark:border-rose-800 dark:text-rose-200'
						"
					>
						<div class="flex items-center justify-between font-semibold">
							<span>Hasil Connection Test Terakhir</span>
							<span v-if="camera.lastTestResult.latencyMs !== undefined" class="font-mono">
								{{ camera.lastTestResult.latencyMs }} ms
							</span>
						</div>
						<p>{{ camera.lastTestResult.message }}</p>
						<p class="text-[11px] opacity-80">
							Diperiksa: {{ formatTime(camera.lastTestResult.checkedAt) }}
							<span v-if="camera.lastSuccessfulConnection">
								• Terakhir Sukses: {{ formatTime(camera.lastSuccessfulConnection) }}
							</span>
						</p>
					</div>
				</div>
			</div>

			<!-- Right Column: Configuration Form (Admin only editable) -->
			<div class="lg:col-span-2">
				<div
					class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-5 space-y-4"
				>
					<div class="flex items-center justify-between pb-2 border-b border-gray-100 dark:border-gray-800">
						<h3 class="text-sm font-bold text-gray-900 dark:text-white">
							Pengaturan Koneksi & Kredensial
						</h3>
						<UBadge v-if="camera.hasCredentials" color="emerald" variant="subtle" size="xs">
							AES-256 Encrypted
						</UBadge>
					</div>

					<UFormGroup label="Nama Kamera">
						<UInput v-model="form.cameraName" :disabled="!isAdmin" />
					</UFormGroup>

					<UFormGroup label="Lokasi">
						<UInput v-model="form.location" :disabled="!isAdmin" />
					</UFormGroup>

					<div class="grid grid-cols-2 gap-3">
						<UFormGroup label="Protokol">
							<USelect
								v-model="form.protocol"
								:disabled="!isAdmin"
								:options="[
									{ label: 'RTSP', value: 'rtsp' },
									{ label: 'ONVIF', value: 'onvif' },
									{ label: 'HTTP MJPEG', value: 'http_mjpeg' },
									{ label: 'HLS', value: 'hls' },
								]"
							/>
						</UFormGroup>
						<UFormGroup label="Port">
							<UInput v-model.number="form.port" type="number" :disabled="!isAdmin" class="font-mono" />
						</UFormGroup>
					</div>

					<UFormGroup label="Stream Path / RTSP Path">
						<UInput v-model="form.streamPath" :disabled="!isAdmin" class="font-mono" />
					</UFormGroup>

					<UFormGroup
						v-if="camera.streamProfiles?.length"
						label="ONVIF Stream Profile"
					>
						<USelect
							v-model="form.selectedProfile"
							:disabled="!isAdmin"
							:options="
								camera.streamProfiles.map((p: any) => ({
									label: `${p.name} (${p.resolution || p.encoding || p.token})`,
									value: p.token,
								}))
							"
							@change="applySelectedProfilePath"
						/>
					</UFormGroup>

					<div v-if="isAdmin" class="p-3 rounded-lg bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 space-y-3">
						<p class="text-xs font-semibold text-gray-700 dark:text-gray-200">
							Update Kredensial (Kosongkan jika tidak diubah)
						</p>
						<UFormGroup label="Username">
							<UInput
								v-model="form.username"
								autocomplete="off"
								:placeholder="camera.hasCredentials ? '(Tersimpan aman)' : 'Username'"
							/>
						</UFormGroup>
						<UFormGroup label="Password">
							<UInput
								v-model="form.password"
								type="password"
								autocomplete="new-password"
								placeholder="••••••••"
							/>
						</UFormGroup>
					</div>

					<div class="flex items-center justify-between pt-2">
						<div>
							<p class="text-xs font-semibold text-gray-900 dark:text-white">
								Aktifkan Live Monitoring
							</p>
							<p class="text-[11px] text-gray-500">Tampilkan kamera di dashboard grid</p>
						</div>
						<UToggle v-model="form.monitoringEnabled" :disabled="!isAdmin" />
					</div>

					<div v-if="isAdmin" class="pt-3 flex flex-col gap-2">
						<UButton
							color="primary"
							block
							:loading="saving"
							@click="saveConfig"
						>
							Simpan Konfigurasi
						</UButton>
						<UButton
							color="emerald"
							variant="soft"
							block
							:loading="testing"
							@click="testConnection"
						>
							Simpan & Uji Koneksi RTSP/ONVIF
						</UButton>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
	import { normalizeRole } from '~/utils/permissions';
	import NetworkCctvStatusBadge from '~/components/network-cctv/StatusBadge.vue';
	import NetworkCctvVideoTile from '~/components/network-cctv/CctvVideoTile.vue';
	import NetworkCctvSecuritySeverityBadge from '~/components/network-cctv/SecuritySeverityBadge.vue';

	useHead({
		title: 'Detail Kamera CCTV - e-Health',
	});

	const route = useRoute();
	const router = useRouter();
	const toast = useToast();
	const { data: session } = useAuth();

	const isAdmin = computed(
		() => normalizeRole(session.value?.user?.role) === 'admin',
	);

	const loading = ref(true);
	const saving = ref(false);
	const testing = ref(false);
	const camera = ref<any>(null);

	const form = reactive({
		cameraName: '',
		location: '',
		protocol: 'rtsp',
		port: 554,
		streamPath: '/stream1',
		selectedProfile: '',
		username: '',
		password: '',
		monitoringEnabled: true,
	});

	function formatTime(val?: string) {
		if (!val) return '-';
		return new Date(val).toLocaleString('id-ID');
	}

	function applySelectedProfilePath() {
		const prof = camera.value?.streamProfiles?.find(
			(p: any) => p.token === form.selectedProfile,
		);
		if (prof?.rtspPath) {
			form.streamPath = prof.rtspPath;
		}
	}

	async function loadDetail() {
		loading.value = true;
		try {
			const res: any = await $fetch(`/api/cctv/cameras/${route.params.id}`);
			camera.value = res?.data?.camera || null;
			if (camera.value) {
				form.cameraName = camera.value.cameraName || '';
				form.location = camera.value.location || '';
				form.protocol = camera.value.protocol || 'rtsp';
				form.port = camera.value.port || 554;
				form.streamPath = camera.value.streamPath || '/stream1';
				form.selectedProfile = camera.value.selectedProfile || '';
				form.monitoringEnabled = Boolean(camera.value.monitoringEnabled);
			}
		} catch (err: any) {
			toast.add({
				title: 'Gagal memuat detail kamera',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			loading.value = false;
		}
	}

	async function saveConfig() {
		saving.value = true;
		try {
			const payload: Record<string, any> = {
				cameraName: form.cameraName,
				location: form.location,
				protocol: form.protocol,
				port: Number(form.port) || 554,
				httpPort: form.protocol === 'http_mjpeg' || form.protocol === 'hls' ? Number(form.port) || 80 : 80,
				streamPath: form.streamPath,
				selectedProfile: form.selectedProfile,
				monitoringEnabled: form.monitoringEnabled,
			};
			if (form.username) payload.username = form.username;
			if (form.password) payload.password = form.password;

			await $fetch(`/api/cctv/cameras/${route.params.id}`, {
				method: 'PUT',
				body: payload,
			});
			form.username = '';
			form.password = '';
			toast.add({
				title: 'Tersimpan',
				description: 'Konfigurasi kamera diperbarui',
				color: 'emerald',
			});
			await loadDetail();
		} catch (err: any) {
			toast.add({
				title: 'Gagal menyimpan konfigurasi',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			saving.value = false;
		}
	}

	async function testConnection() {
		if (isAdmin.value) {
			await saveConfig();
		}
		testing.value = true;
		try {
			const res: any = await $fetch(
				`/api/cctv/cameras/${route.params.id}/test-connection`,
				{ method: 'POST' },
			);
			const r = res?.data;
			toast.add({
				title: r?.success ? 'Koneksi Berhasil' : 'Koneksi Gagal',
				description: r?.message || '',
				color: r?.success ? 'emerald' : 'red',
			});
			await loadDetail();
		} catch (err: any) {
			toast.add({
				title: 'Gagal menguji koneksi',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			testing.value = false;
		}
	}

	async function deleteCamera() {
		if (!confirm(`Hapus kamera "${camera.value?.cameraName}"?`)) return;
		try {
			await $fetch(`/api/cctv/cameras/${route.params.id}`, {
				method: 'DELETE',
			});
			toast.add({ title: 'Kamera dihapus', color: 'gray' });
			router.push('/network-cctv');
		} catch (err: any) {
			toast.add({
				title: 'Gagal menghapus',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		}
	}

	onMounted(() => {
		loadDetail();
	});
</script>
