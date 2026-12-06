<template>
	<UModal v-model="open" :ui="{ width: 'sm:max-w-xl' }">
		<UCard
			:ui="{
				ring: '',
				divide: 'divide-y divide-gray-100 dark:divide-gray-800',
			}"
		>
			<template #header>
				<div class="flex items-center justify-between">
					<div>
						<h3 class="text-base font-bold text-gray-900 dark:text-white">
							{{
								isEdit
									? 'Konfigurasi Koneksi CCTV'
									: 'Tambahkan Kamera CCTV ke Monitoring'
							}}
						</h3>
						<p class="text-xs text-gray-500 mt-0.5">
							Kredensial dienkripsi AES-256-GCM di backend & tidak pernah
							ditampilkan plaintext.
						</p>
					</div>
					<UButton
						color="gray"
						variant="ghost"
						icon="i-heroicons-x-mark"
						@click="open = false"
					/>
				</div>
			</template>

			<div class="space-y-4">
				<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
					<UFormGroup label="Nama Kamera" required>
						<UInput
							v-model="form.cameraName"
							placeholder="Contoh: CCTV Lobi Utama"
						/>
					</UFormGroup>
					<UFormGroup label="Lokasi / Ruangan">
						<UInput
							v-model="form.location"
							placeholder="Contoh: Lobi IGD Lantai 1"
						/>
					</UFormGroup>
				</div>

				<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
					<UFormGroup label="IP Address Kamera" required class="sm:col-span-2">
						<UInput
							v-model="form.ipAddress"
							:disabled="isEdit"
							placeholder="192.168.1.50"
							class="font-mono"
						/>
					</UFormGroup>
					<UFormGroup label="Protokol">
						<USelect v-model="form.protocol" :options="protocolOptions" />
					</UFormGroup>
				</div>

				<div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
					<UFormGroup label="Port RTSP / HTTP">
						<UInput
							v-model.number="form.port"
							type="number"
							placeholder="554"
							class="font-mono"
						/>
					</UFormGroup>
					<UFormGroup label="Stream Path" class="sm:col-span-2">
						<UInput
							v-model="form.streamPath"
							placeholder="/Streaming/Channels/101"
							class="font-mono"
						/>
					</UFormGroup>
				</div>

				<UFormGroup
					label="RTSP / Stream URL (Tanpa Kredensial)"
					help="Format aman: rtsp://<camera-ip>:554/<stream-path>"
				>
					<UInput
						v-model="computedPreviewUrl"
						readonly
						color="gray"
						class="font-mono text-xs"
					/>
				</UFormGroup>

				<div
					class="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 space-y-3"
				>
					<div class="flex items-center justify-between">
						<span
							class="text-xs font-semibold text-gray-800 dark:text-gray-200"
						>
							Kredensial Resmi Kamera
						</span>
						<UBadge
							v-if="isEdit && initialCamera?.hasCredentials"
							color="emerald"
							variant="subtle"
							size="xs"
						>
							Tersimpan Terenkripsi
						</UBadge>
					</div>
					<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
						<UFormGroup label="Username">
							<UInput
								v-model="form.username"
								autocomplete="off"
								:placeholder="
									isEdit && initialCamera?.hasCredentials
										? '(Biarkan kosong jika tetap)'
										: 'Username kamera'
								"
							/>
						</UFormGroup>
						<UFormGroup label="Password">
							<UInput
								v-model="form.password"
								type="password"
								autocomplete="new-password"
								:placeholder="
									isEdit && initialCamera?.hasCredentials
										? '••••••••'
										: 'Password kamera'
								"
							/>
						</UFormGroup>
					</div>
				</div>

				<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
					<UFormGroup label="Manufacturer / Vendor">
						<UInput
							v-model="form.manufacturer"
							placeholder="Hikvision / Dahua / ONVIF"
						/>
					</UFormGroup>
					<UFormGroup label="Model Kamera">
						<UInput v-model="form.modelName" placeholder="DS-2CD1023G0" />
					</UFormGroup>
				</div>

				<div class="flex items-center justify-between pt-1">
					<div>
						<p class="text-xs font-semibold text-gray-800 dark:text-gray-200">
							Aktifkan di Live Monitoring Dashboard
						</p>
						<p class="text-[11px] text-gray-500">
							Kamera akan tampil pada grid CCTV Monitoring & dicek berkala.
						</p>
					</div>
					<UToggle v-model="form.monitoringEnabled" />
				</div>
			</div>

			<template #footer>
				<div class="flex justify-end gap-2">
					<UButton color="gray" variant="soft" @click="open = false">
						Batal
					</UButton>
					<UButton color="primary" :loading="saving" @click="handleSave">
						{{ isEdit ? 'Simpan Konfigurasi' : 'Simpan & Tambahkan' }}
					</UButton>
				</div>
			</template>
		</UCard>
	</UModal>
</template>

<script setup lang="ts">
	interface Props {
		modelValue: boolean;
		initialCamera?: any;
		candidateDevice?: any;
	}

	const props = defineProps<Props>();
	const emit = defineEmits<{
		(e: 'update:modelValue', v: boolean): void;
		(e: 'saved', camera: any): void;
	}>();

	const toast = useToast();
	const saving = ref(false);

	const open = computed({
		get: () => props.modelValue,
		set: (v) => emit('update:modelValue', v),
	});

	const isEdit = computed(() => Boolean(props.initialCamera?._id));

	const protocolOptions = [
		{ label: 'RTSP (H.264/H.265)', value: 'rtsp' },
		{ label: 'ONVIF + RTSP', value: 'onvif' },
		{ label: 'HTTP MJPEG Stream', value: 'http_mjpeg' },
		{ label: 'HLS (.m3u8)', value: 'hls' },
	];

	const form = reactive({
		cameraName: '',
		location: '',
		ipAddress: '',
		protocol: 'rtsp',
		port: 554,
		streamPath: '/stream1',
		username: '',
		password: '',
		manufacturer: '',
		modelName: '',
		monitoringEnabled: true,
		onvifSupported: false,
		onvifEndpoint: '',
		macAddress: '',
		deviceId: '',
	});

	const computedPreviewUrl = computed(() => {
		const ip = form.ipAddress || '<camera-ip>';
		const path = form.streamPath.startsWith('/')
			? form.streamPath
			: `/${form.streamPath}`;
		if (form.protocol === 'http_mjpeg' || form.protocol === 'hls') {
			return `http://${ip}:${form.port || 80}${path}`;
		}
		return `rtsp://${ip}:${form.port || 554}${path}`;
	});

	watch(
		() => form.protocol,
		(protocol) => {
			form.port = protocol === 'http_mjpeg' || protocol === 'hls' ? 80 : 554;
		},
		{ flush: 'sync' },
	);

	watch(
		() => props.modelValue,
		(isOpen) => {
			if (!isOpen) return;
			const src = props.initialCamera || props.candidateDevice;
			if (props.initialCamera?._id) {
				form.cameraName = src.cameraName || '';
				form.location = src.location || '';
				form.ipAddress = src.ipAddress || '';
				form.protocol = src.protocol || 'rtsp';
				form.port = src.port || 554;
				form.streamPath = src.streamPath || '/stream1';
				form.username = '';
				form.password = '';
				form.manufacturer = src.manufacturer || '';
				form.modelName = src.modelName || '';
				form.monitoringEnabled = src.monitoringEnabled ?? true;
				form.onvifSupported = Boolean(src.onvifSupported);
				form.onvifEndpoint = src.onvifEndpoint || '';
				form.macAddress = src.macAddress || '';
				form.deviceId = src.deviceId || '';
			} else if (props.candidateDevice) {
				const isEzviz =
					Boolean(src.metadata?.ezvizMode) ||
					String(src.manufacturer || src.vendor || '')
						.toLowerCase()
						.includes('ezviz');
				form.cameraName = src.hostname || `CCTV ${src.ipAddress}`;
				form.location = '';
				form.ipAddress = src.ipAddress || '';
				form.protocol = src.onvifSupported ? 'onvif' : 'rtsp';
				form.port = 554;
				form.streamPath = isEzviz ? '/h264_stream' : '/Streaming/Channels/101';
				form.username = '';
				form.password = '';
				form.manufacturer = src.manufacturer || src.vendor || '';
				form.modelName = src.modelName || 'IP Camera';
				form.monitoringEnabled = true;
				form.onvifSupported = Boolean(src.onvifSupported);
				form.onvifEndpoint = src.onvifEndpoint || '';
				form.macAddress = src.macAddress || '';
				form.deviceId = src._id || '';
			} else {
				form.cameraName = '';
				form.location = '';
				form.ipAddress = '';
				form.protocol = 'rtsp';
				form.port = 554;
				form.streamPath = '/stream1';
				form.username = '';
				form.password = '';
				form.manufacturer = '';
				form.modelName = '';
				form.monitoringEnabled = true;
				form.onvifSupported = false;
				form.onvifEndpoint = '';
				form.macAddress = '';
				form.deviceId = '';
			}
		},
	);

	async function handleSave() {
		if (!form.cameraName || !form.ipAddress) {
			toast.add({
				title: 'Data belum lengkap',
				description: 'Nama kamera dan IP Address wajib diisi',
				color: 'amber',
			});
			return;
		}
		saving.value = true;
		try {
			const payload: Record<string, any> = {
				cameraName: form.cameraName,
				location: form.location,
				ipAddress: form.ipAddress,
				protocol: form.protocol,
				port: Number(form.port) || 554,
				httpPort:
					form.protocol === 'http_mjpeg' || form.protocol === 'hls'
						? Number(form.port) || 80
						: 80,
				streamPath: form.streamPath,
				rtspUrl: computedPreviewUrl.value,
				manufacturer: form.manufacturer,
				modelName: form.modelName,
				monitoringEnabled: form.monitoringEnabled,
				onvifSupported: form.onvifSupported,
				onvifEndpoint: form.onvifEndpoint,
				macAddress: form.macAddress,
				deviceId: form.deviceId || undefined,
				discoveryMethod: props.candidateDevice ? 'auto' : 'manual',
			};
			if (form.username) payload.username = form.username;
			if (form.password) payload.password = form.password;

			const res: any = isEdit.value
				? await $fetch(`/api/cctv/cameras/${props.initialCamera._id}`, {
						method: 'PUT',
						body: payload,
					})
				: await $fetch('/api/cctv/cameras', {
						method: 'POST',
						body: payload,
					});

			toast.add({
				title: 'Berhasil',
				description: isEdit.value
					? 'Konfigurasi CCTV berhasil diperbarui'
					: 'Kamera CCTV berhasil ditambahkan ke sistem',
				color: 'emerald',
			});
			emit('saved', res?.data);
			open.value = false;
		} catch (err: any) {
			toast.add({
				title: 'Gagal menyimpan kamera',
				description:
					err?.data?.error?.message || err?.message || 'Terjadi kesalahan',
				color: 'red',
			});
		} finally {
			saving.value = false;
		}
	}
</script>
