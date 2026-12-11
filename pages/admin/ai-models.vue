<template>
	<div class="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
		<!-- Header -->
		<header class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-gray-200 dark:border-gray-800">
			<div class="flex items-center gap-3">
				<UButton to="/admin" icon="i-heroicons-arrow-left" color="gray" variant="ghost" size="sm" />
				<div class="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 border border-emerald-100 dark:border-emerald-800/60">
					<UIcon name="i-heroicons-cpu-chip" class="w-6 h-6" />
				</div>
				<div>
					<h1 class="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
						AI Model Training Dashboard (Wajah &amp; Benda)
					</h1>
					<p class="text-xs sm:text-sm text-gray-500">
						Kelola dataset &amp; akurasi model wajah (SSD MobileNetV1 + 68-Landmark), model benda (COCO-SSD MobileNetV2 + Custom Embedding), serta deteksi teks (Tesseract OCR) untuk <code class="font-mono">/cam</code> dan <code class="font-mono">/view</code>.
					</p>
				</div>
			</div>
			<div class="flex items-center gap-2">
				<UButton to="/cam" size="sm" color="emerald" variant="soft" icon="i-heroicons-video-camera">
					Buka /cam
				</UButton>
				<UButton to="/view" size="sm" color="cyan" variant="soft" icon="i-heroicons-computer-desktop">
					Buka /view
				</UButton>
			</div>
		</header>

		<!-- Switch Tabs: Wajah vs Benda -->
		<div class="flex items-center gap-2">
			<UButton
				size="sm"
				:color="activeTab === 'face' ? 'emerald' : 'gray'"
				:variant="activeTab === 'face' ? 'solid' : 'soft'"
				icon="i-heroicons-face-smile"
				@click="activeTab = 'face'"
			>
				Training Model Wajah ({{ profiles.length }})
			</UButton>
			<UButton
				size="sm"
				:color="activeTab === 'object' ? 'cyan' : 'gray'"
				:variant="activeTab === 'object' ? 'solid' : 'soft'"
				icon="i-heroicons-cube"
				@click="activeTab = 'object'"
			>
				Training Model Benda ({{ objectProfiles.length }})
			</UButton>
		</div>

		<div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
			<!-- Left 2 Cols -->
			<div class="lg:col-span-2 space-y-5">
				<!-- TAB 1: FACE MODEL TRAINING -->
				<template v-if="activeTab === 'face'">
					<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-5 space-y-4">
						<div class="flex items-center justify-between">
							<h2 class="text-sm font-bold text-gray-900 dark:text-white">
								Upload Foto Wajah untuk Training Model (SSD MobileNetV1 • 128-D)
							</h2>
							<UBadge color="emerald" variant="subtle" size="xs">Targeting Muka Presisi</UBadge>
						</div>

						<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
							<div>
								<label class="text-gray-500 block mb-1">Nama / Label</label>
								<UInput v-model="uploadForm.label" placeholder="Contoh: Dr. Andi Wijaya" size="sm" />
							</div>
							<div>
								<label class="text-gray-500 block mb-1">Kategori / Jabatan</label>
								<UInput v-model="uploadForm.roleTag" placeholder="Contoh: Dokter Spesialis" size="sm" />
							</div>
						</div>

						<div class="flex flex-wrap items-center gap-3">
							<label class="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-2">
								<UIcon name="i-heroicons-arrow-up-tray" class="w-4 h-4" />
								<span>{{ trainingBusy ? 'Memproses Model Wajah...' : 'Upload Foto Wajah (.jpg / .png)' }}</span>
								<input type="file" accept="image/*" class="hidden" :disabled="trainingBusy" @change="handleUploadFacePhoto" />
							</label>

							<label class="px-4 py-2.5 rounded-lg bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-2 border border-gray-200 dark:border-gray-700">
								<UIcon name="i-heroicons-document-arrow-up" class="w-4 h-4" />
								<span>Import Model Wajah JSON</span>
								<input type="file" accept=".json,application/json" class="hidden" :disabled="trainingBusy" @change="handleImportJson" />
							</label>

							<UButton
								size="xs"
								color="gray"
								variant="soft"
								icon="i-heroicons-arrow-down-tray"
								:disabled="!profiles.length"
								@click="exportJsonRegistry"
							>
								Export Model JSON
							</UButton>
						</div>
					</div>

					<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-5 space-y-3">
						<div class="flex items-center justify-between">
							<h3 class="text-sm font-bold text-gray-900 dark:text-white">
								Daftar Model Wajah Terlatih ({{ profiles.length }})
							</h3>
							<UButton size="2xs" color="gray" variant="ghost" icon="i-heroicons-arrow-path" @click="loadRegistry">
								Refresh
							</UButton>
						</div>

						<div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
							<table class="w-full text-xs text-left">
								<thead class="bg-gray-50 dark:bg-gray-800/80 text-gray-500">
									<tr>
										<th class="px-3 py-2.5">Nama / Label</th>
										<th class="px-3 py-2.5">Kategori</th>
										<th class="px-3 py-2.5">Sampel Descriptor</th>
										<th class="px-3 py-2.5">Diperbarui</th>
										<th class="px-3 py-2.5 text-right">Aksi</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-gray-100 dark:divide-gray-800">
									<tr v-if="!profiles.length">
										<td colspan="5" class="px-4 py-6 text-center text-gray-400">
											Belum ada model wajah tersimpan. Upload foto di atas atau rekam langsung di <code class="font-mono">/cam</code>.
										</td>
									</tr>
									<tr v-for="p in profiles" :key="p._id">
										<td class="px-3 py-2.5 font-semibold text-gray-900 dark:text-white">{{ p.label }}</td>
										<td class="px-3 py-2.5">{{ p.roleTag }}</td>
										<td class="px-3 py-2.5 font-mono">{{ p.sampleCount }} × 128-D</td>
										<td class="px-3 py-2.5 text-gray-500">{{ new Date(p.updatedAt).toLocaleString('id-ID') }}</td>
										<td class="px-3 py-2.5 text-right">
											<UButton size="2xs" color="red" variant="ghost" icon="i-heroicons-trash" @click="deleteProfile(p._id)" />
										</td>
									</tr>
								</tbody>
							</table>
						</div>
					</div>
				</template>

				<!-- TAB 2: OBJECT MODEL TRAINING -->
				<template v-else>
					<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-5 space-y-4">
						<div class="flex items-center justify-between">
							<h2 class="text-sm font-bold text-gray-900 dark:text-white">
								Upload &amp; Training Model Benda / Peralatan (COCO-SSD + 64-D Visual Embedding)
							</h2>
							<UBadge color="cyan" variant="subtle" size="xs">Targeting Benda Presisi</UBadge>
						</div>

						<div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
							<div>
								<label class="text-gray-500 block mb-1">Nama Benda / Peralatan</label>
								<UInput v-model="objectForm.label" placeholder="Mis: Stetoskop Poli / Laptop Kasir" size="sm" />
							</div>
							<div>
								<label class="text-gray-500 block mb-1">Kategori Benda</label>
								<UInput v-model="objectForm.categoryTag" placeholder="Mis: Alat Medis / Inventaris" size="sm" />
							</div>
							<div>
								<label class="text-gray-500 block mb-1">Hint Kelas COCO (Opsional)</label>
								<USelect
									v-model="objectForm.cocoClassHint"
									size="sm"
									:options="cocoHintOptions"
								/>
							</div>
						</div>

						<div class="flex flex-wrap items-center gap-3">
							<label class="px-4 py-2.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-2">
								<UIcon name="i-heroicons-arrow-up-tray" class="w-4 h-4" />
								<span>{{ trainingBusy ? 'Mengekstrak Fitur Benda...' : 'Upload Foto Benda (bisa banyak foto)' }}</span>
								<input
									type="file"
									accept="image/*"
									multiple
									class="hidden"
									:disabled="trainingBusy"
									@change="handleUploadObjectPhoto"
								/>
							</label>

							<label class="px-4 py-2.5 rounded-lg bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-800 dark:text-gray-200 text-xs font-semibold cursor-pointer inline-flex items-center gap-2 border border-gray-200 dark:border-gray-700">
								<UIcon name="i-heroicons-document-arrow-up" class="w-4 h-4" />
								<span>Import Model Benda JSON</span>
								<input
									type="file"
									accept=".json,application/json"
									class="hidden"
									:disabled="trainingBusy"
									@change="handleImportObjectJson"
								/>
							</label>

							<UButton
								size="xs"
								color="cyan"
								variant="soft"
								icon="i-heroicons-sparkles"
								:loading="trainingBusy"
								@click="seedDummyObjects"
							>
								Isi Gambar Benda Dummy
							</UButton>

							<UButton
								size="xs"
								color="gray"
								variant="soft"
								icon="i-heroicons-arrow-down-tray"
								:disabled="!objectProfiles.length"
								@click="exportObjectJson"
							>
								Export Model Benda JSON
							</UButton>
						</div>

						<p class="text-[11px] text-gray-400 leading-relaxed">
							Data training = foto benda (semakin banyak sudut/pencahayaan, semakin akurat).
							Model hasil training dapat di-export sebagai JSON lalu di-import kembali di perangkat lain.
						</p>
					</div>

					<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-5 space-y-3">
						<div class="flex items-center justify-between">
							<h3 class="text-sm font-bold text-gray-900 dark:text-white">
								Daftar Model Benda Terlatih ({{ objectProfiles.length }})
							</h3>
							<UButton size="2xs" color="gray" variant="ghost" icon="i-heroicons-arrow-path" @click="loadRegistry">
								Refresh
							</UButton>
						</div>

						<div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
							<table class="w-full text-xs text-left">
								<thead class="bg-gray-50 dark:bg-gray-800/80 text-gray-500">
									<tr>
										<th class="px-3 py-2.5">Preview</th>
										<th class="px-3 py-2.5">Nama Benda</th>
										<th class="px-3 py-2.5">Kategori &amp; Hint</th>
										<th class="px-3 py-2.5">Sampel</th>
										<th class="px-3 py-2.5 text-right">Aksi</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-gray-100 dark:divide-gray-800">
									<tr v-if="!objectProfiles.length">
										<td colspan="5" class="px-4 py-6 text-center text-gray-400">
											Belum ada model benda khusus. Upload foto benda di atas atau capture langsung di <code class="font-mono">/cam</code>.
										</td>
									</tr>
									<tr v-for="obj in objectProfiles" :key="obj._id">
										<td class="px-3 py-2">
											<img
												v-if="obj.thumbnailDataUrl"
												:src="obj.thumbnailDataUrl"
												alt="thumb"
												class="w-10 h-10 rounded-lg object-cover border border-gray-200 dark:border-gray-700"
											/>
											<div v-else class="w-10 h-10 rounded-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-400">
												<UIcon name="i-heroicons-cube" class="w-5 h-5" />
											</div>
										</td>
										<td class="px-3 py-2.5 font-semibold text-gray-900 dark:text-white">{{ obj.label }}</td>
										<td class="px-3 py-2.5">
											<span>{{ obj.categoryTag }}</span>
											<span v-if="obj.cocoClassHint" class="block text-[10px] font-mono text-cyan-600 dark:text-cyan-400">
												hint: {{ obj.cocoClassHint }}
											</span>
										</td>
										<td class="px-3 py-2.5 font-mono">{{ obj.sampleCount }} × 64-D</td>
										<td class="px-3 py-2.5 text-right">
											<UButton size="2xs" color="red" variant="ghost" icon="i-heroicons-trash" @click="deleteObjectProfile(obj._id)" />
										</td>
									</tr>
								</tbody>
							</table>
						</div>
					</div>
				</template>
			</div>

			<!-- Right Col: High-Accuracy Model Parameters & Absence Config -->
			<div class="space-y-4">
				<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-5 space-y-4 text-xs">
					<h3 class="text-sm font-bold text-gray-900 dark:text-white border-b border-gray-100 dark:border-gray-800 pb-2">
						Parameter Akurasi &amp; Deteksi Kehadiran AI
					</h3>

					<div class="space-y-3">
						<div>
							<label class="text-gray-500 block mb-1">Nama Konfigurasi Model</label>
							<UInput v-model="configForm.customModelLabel" size="xs" />
						</div>

						<div>
							<label class="text-gray-500 block mb-1">Engine Deteksi Wajah (Targeting Muka)</label>
							<USelect
								v-model="configForm.faceDetectorEngine"
								size="xs"
								:options="[
									{ label: 'SSD MobileNetV1 + 68-Landmark (Akurasi Tinggi)', value: 'ssd_mobilenetv1' },
									{ label: 'TinyFaceDetector (Cepat / Low-End)', value: 'tiny_face' },
								]"
							/>
						</div>

						<div>
							<label class="text-gray-500 block mb-1">Engine Deteksi Benda (COCO-SSD)</label>
							<USelect
								v-model="configForm.cocoModelBase"
								size="xs"
								:options="[
									{ label: 'MobileNetV2 Full (Akurasi Tinggi)', value: 'mobilenet_v2' },
									{ label: 'Lite MobileNetV2 (Cepat)', value: 'lite_mobilenet_v2' },
								]"
							/>
						</div>

						<div>
							<label class="text-gray-500 block mb-1">
								Face Match Threshold (Euclidean): <strong>{{ configForm.faceThreshold }}</strong>
							</label>
							<input v-model.number="configForm.faceThreshold" type="range" min="0.35" max="0.7" step="0.02" class="w-full" />
							<p class="text-[11px] text-gray-400">Default ketat: 0.50 agar tidak salah identifikasi</p>
						</div>

						<div>
							<label class="text-gray-500 block mb-1">
								Min Confidence Wajah (SSD / Tiny): <strong>{{ configForm.minScore }}</strong>
							</label>
							<input v-model.number="configForm.minScore" type="range" min="0.3" max="0.85" step="0.05" class="w-full" />
						</div>

						<div>
							<label class="text-gray-500 block mb-1">
								Min Confidence Benda (COCO-SSD): <strong>{{ configForm.cocoScoreThreshold }}</strong>
							</label>
							<input v-model.number="configForm.cocoScoreThreshold" type="range" min="0.3" max="0.85" step="0.05" class="w-full" />
						</div>

						<div>
							<label class="text-gray-500 block mb-1">
								Similarity Match Benda Custom: <strong>{{ configForm.objectThreshold }}</strong>
							</label>
							<input v-model.number="configForm.objectThreshold" type="range" min="0.6" max="0.95" step="0.02" class="w-full" />
						</div>

						<label class="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 cursor-pointer">
							<span class="text-[11px] font-medium text-gray-700 dark:text-gray-300">
								Fokus Benda Saja (Abai kotak "Person" agar targeting tepat di benda)
							</span>
							<input v-model="configForm.excludePersonInObjectMode" type="checkbox" class="rounded" />
						</label>

						<div class="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-3">
							<p class="text-[11px] font-bold text-gray-700 dark:text-gray-300">
								Deteksi Teks (OCR Tesseract)
							</p>

							<div>
								<label class="text-gray-500 block mb-1">Bahasa OCR</label>
								<USelect
									v-model="configForm.ocrLanguages"
									size="xs"
									:options="[
										{ label: 'Indonesia + Inggris (Rekomendasi)', value: 'eng+ind' },
										{ label: 'Indonesia saja', value: 'ind' },
										{ label: 'Inggris saja', value: 'eng' },
									]"
								/>
							</div>

							<div>
								<label class="text-gray-500 block mb-1">
									Min Confidence Teks: <strong>{{ configForm.ocrMinConfidence }}%</strong>
								</label>
								<input v-model.number="configForm.ocrMinConfidence" type="range" min="30" max="90" step="1" class="w-full" />
							</div>

							<div>
								<label class="text-gray-500 block mb-1">
									Interval Scan OCR: <strong>{{ (configForm.ocrIntervalMs / 1000).toFixed(1) }} detik</strong>
								</label>
								<input v-model.number="configForm.ocrIntervalMs" type="range" min="500" max="5000" step="250" class="w-full" />
								<p class="text-[11px] text-gray-400">
									Full-frame scan untuk menemukan teks baru. Teks yang sudah terdeteksi
									diperbarui otomatis ±4–5x/detik dari area teks saja.
								</p>
							</div>
						</div>

						<div>
							<label class="text-gray-500 block mb-1">
								Batas Alert Meninggalkan Kamera: <strong>{{ (configForm.absenceTimeoutMs / 1000).toFixed(1) }} detik</strong>
							</label>
							<input v-model.number="configForm.absenceTimeoutMs" type="range" min="1500" max="10000" step="500" class="w-full" />
						</div>

						<UButton block color="emerald" size="sm" :loading="savingConfig" @click="saveAiConfig">
							Simpan Parameter Akurasi AI
						</UButton>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
	import { computeObjectGridEmbeddingFromRgba } from '~/utils/face-recognition';

	useHead({ title: 'AI Model Training Dashboard - e-Health' });

	const toast = useToast();
	const activeTab = ref<'face' | 'object'>('face');
	const profiles = ref<any[]>([]);
	const objectProfiles = ref<any[]>([]);
	const trainingBusy = ref(false);
	const savingConfig = ref(false);

	const uploadForm = reactive({
		label: '',
		roleTag: 'Staf / Dokter',
	});

	const objectForm = reactive({
		label: '',
		categoryTag: 'Alat Medis / Inventaris',
		cocoClassHint: '',
	});

	const cocoHintOptions = [
		{ label: 'Auto Deteksi / Custom Bebas', value: '' },
		{ label: 'HP / Ponsel (cell phone)', value: 'cell phone' },
		{ label: 'Laptop (laptop)', value: 'laptop' },
		{ label: 'Botol (bottle)', value: 'bottle' },
		{ label: 'Gelas / Cangkir (cup)', value: 'cup' },
		{ label: 'Buku / Dokumen (book)', value: 'book' },
		{ label: 'Keyboard (keyboard)', value: 'keyboard' },
		{ label: 'Mouse (mouse)', value: 'mouse' },
		{ label: 'Kursi (chair)', value: 'chair' },
		{ label: 'Tas Ransel (backpack)', value: 'backpack' },
		{ label: 'Remote (remote)', value: 'remote' },
	];

	const configForm = reactive({
		customModelLabel: 'SSD MobileNetV1 + 68-Landmark + COCO-SSD MobileNetV2 + Tesseract OCR',
		faceThreshold: 0.5,
		detectorInputSize: 416,
		minScore: 0.55,
		cocoScoreThreshold: 0.55,
		faceDetectorEngine: 'ssd_mobilenetv1',
		cocoModelBase: 'mobilenet_v2',
		excludePersonInObjectMode: true,
		objectThreshold: 0.78,
		ocrMinConfidence: 58,
		ocrIntervalMs: 1200,
		ocrLanguages: 'eng+ind',
		absenceTimeoutMs: 2500,
	});

	let faceapiMod: any = null;
	let loadedFace = false;
	let cocoModel: any = null;

	async function ensureFaceModels() {
		if (loadedFace && faceapiMod) return faceapiMod;
		faceapiMod = await import('@vladmandic/face-api');
		const base = '/models/face-api';
		await Promise.all([
			faceapiMod.nets.ssdMobilenetv1.loadFromUri(base),
			faceapiMod.nets.faceLandmark68Net.loadFromUri(base),
			faceapiMod.nets.tinyFaceDetector.loadFromUri(base),
			faceapiMod.nets.faceLandmark68TinyNet.loadFromUri(base),
			faceapiMod.nets.faceRecognitionNet.loadFromUri(base),
		]);
		loadedFace = true;
		return faceapiMod;
	}

	async function ensureCocoModel() {
		if (cocoModel) return cocoModel;
		await import('@tensorflow/tfjs');
		const cocoSsd = await import('@tensorflow-models/coco-ssd');
		cocoModel = await cocoSsd.load({
			base: configForm.cocoModelBase === 'lite_mobilenet_v2' ? 'lite_mobilenet_v2' : 'mobilenet_v2',
		});
		return cocoModel;
	}

	async function loadRegistry() {
		const res: any = await $fetch('/api/droidcam/faces');
		profiles.value = res?.data?.profiles || [];
		objectProfiles.value = res?.data?.objectProfiles || [];
		if (res?.data?.config) {
			Object.assign(configForm, res.data.config);
		}
	}

	async function handleUploadFacePhoto(ev: Event) {
		const input = ev.target as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		if (!uploadForm.label.trim()) {
			toast.add({ title: 'Isi Nama / Label terlebih dahulu', color: 'amber' });
			input.value = '';
			return;
		}
		trainingBusy.value = true;
		try {
			const fapi = await ensureFaceModels();
			const img = await fapi.bufferToImage(file);
			const det = await fapi
				.detectSingleFace(img, new fapi.SsdMobilenetv1Options({ minConfidence: 0.4 }))
				.withFaceLandmarks(false)
				.withFaceDescriptor();
			if (!det?.descriptor) {
				toast.add({ title: 'Wajah tidak ditemukan di foto tersebut', color: 'amber' });
				return;
			}
			await $fetch('/api/droidcam/faces', {
				method: 'POST',
				body: {
					label: uploadForm.label.trim(),
					roleTag: uploadForm.roleTag.trim() || 'Staf / Dokter',
					descriptors: [Array.from(det.descriptor)],
				},
			});
			toast.add({ title: `Model wajah "${uploadForm.label}" berhasil dilatih & diupload`, color: 'emerald' });
			uploadForm.label = '';
			await loadRegistry();
		} catch (err: any) {
			toast.add({ title: 'Gagal memproses foto', description: err?.message, color: 'red' });
		} finally {
			trainingBusy.value = false;
			input.value = '';
		}
	}

	async function handleUploadObjectPhoto(ev: Event) {
		const input = ev.target as HTMLInputElement;
		const files = Array.from(input.files || []);
		if (!files.length) return;
		if (!objectForm.label.trim()) {
			toast.add({ title: 'Isi Nama Benda terlebih dahulu', color: 'amber' });
			input.value = '';
			return;
		}
		trainingBusy.value = true;
		let successCount = 0;
		try {
			const fapi = await ensureFaceModels();
			const label = objectForm.label.trim();
			const categoryTag = objectForm.categoryTag.trim() || 'Benda / Peralatan';
			let autoHint = objectForm.cocoClassHint;

			for (const file of files) {
				try {
					const img: HTMLImageElement = await fapi.bufferToImage(file);
					let targetBox: { x: number; y: number; width: number; height: number } | undefined;

					try {
						const model = await ensureCocoModel();
						const preds = await model.detect(img, 5, 0.4);
						const nonPerson = preds.filter(
							(p: any) => String(p.class).toLowerCase() !== 'person',
						);
						if (nonPerson[0]) {
							const [bx, by, bw, bh] = nonPerson[0].bbox;
							targetBox = { x: bx, y: by, width: bw, height: bh };
							if (!autoHint) autoHint = String(nonPerson[0].class).toLowerCase();
						}
					} catch {
						// Use central crop fallback for custom equipment
					}

					const sx = targetBox ? Math.max(0, Math.floor(targetBox.x)) : Math.floor(img.width * 0.1);
					const sy = targetBox ? Math.max(0, Math.floor(targetBox.y)) : Math.floor(img.height * 0.1);
					const sw = targetBox
						? Math.max(16, Math.min(img.width - sx, Math.floor(targetBox.width)))
						: Math.floor(img.width * 0.8);
					const sh = targetBox
						? Math.max(16, Math.min(img.height - sy, Math.floor(targetBox.height)))
						: Math.floor(img.height * 0.8);

					const c = document.createElement('canvas');
					c.width = 48;
					c.height = 48;
					const ctx = c.getContext('2d');
					ctx?.drawImage(img, sx, sy, sw, sh, 0, 0, 48, 48);
					const imgData = ctx?.getImageData(0, 0, 48, 48);
					const embedding = imgData
						? computeObjectGridEmbeddingFromRgba(imgData.data, 48, 48)
						: new Array(64).fill(0);
					const thumb = c.toDataURL('image/jpeg', 0.75);

					await $fetch('/api/droidcam/objects', {
						method: 'POST',
						body: {
							label,
							categoryTag,
							cocoClassHint: autoHint,
							embeddings: [embedding],
							thumbnailDataUrl: thumb,
						},
					});
					successCount++;
				} catch (fileErr: any) {
					console.warn('[AI Objects] Gagal memproses salah satu foto:', fileErr);
				}
			}

			if (successCount > 0) {
				toast.add({
					title: `${successCount} foto benda "${label}" berhasil dilatih`,
					description: 'Semakin banyak sampel foto, semakin akurat pencocokan benda kustom.',
					color: 'emerald',
				});
				objectForm.label = '';
				await loadRegistry();
			} else {
				toast.add({ title: 'Tidak ada foto benda yang valid', color: 'amber' });
			}
		} catch (err: any) {
			toast.add({ title: 'Gagal memproses foto benda', description: err?.message, color: 'red' });
		} finally {
			trainingBusy.value = false;
			input.value = '';
		}
	}

	async function handleImportJson(ev: Event) {
		const input = ev.target as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		trainingBusy.value = true;
		try {
			const raw = JSON.parse(await file.text());
			const list = Array.isArray(raw) ? raw : [raw];
			let count = 0;
			for (const item of list) {
				if (item?.label && Array.isArray(item?.descriptors)) {
					await $fetch('/api/droidcam/faces', {
						method: 'POST',
						body: {
							label: item.label,
							roleTag: item.roleTag || 'Imported Model',
							descriptors: item.descriptors,
						},
					});
					count++;
				}
			}
			toast.add({ title: `${count} profil model wajah diimpor`, color: 'emerald' });
			await loadRegistry();
		} catch (err: any) {
			toast.add({ title: 'Format JSON model tidak valid', description: err?.message, color: 'red' });
		} finally {
			trainingBusy.value = false;
			input.value = '';
		}
	}

	function exportJsonRegistry() {
		const payload = JSON.stringify(
			profiles.value.map((p) => ({
				label: p.label,
				roleTag: p.roleTag,
				descriptors: p.descriptors,
			})),
			null,
			2,
		);
		const blob = new Blob([payload], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `ehealth-face-models-${Date.now()}.json`;
		a.click();
		URL.revokeObjectURL(url);
	}

	function exportObjectJson() {
		const payload = JSON.stringify(
			objectProfiles.value.map((o) => ({
				label: o.label,
				categoryTag: o.categoryTag,
				cocoClassHint: o.cocoClassHint,
				embeddings: o.embeddings,
			})),
			null,
			2,
		);
		const blob = new Blob([payload], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `ehealth-object-models-${Date.now()}.json`;
		a.click();
		URL.revokeObjectURL(url);
	}

	async function handleImportObjectJson(ev: Event) {
		const input = ev.target as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		trainingBusy.value = true;
		try {
			const raw = JSON.parse(await file.text());
			const list = Array.isArray(raw) ? raw : [raw];
			let count = 0;
			for (const item of list) {
				if (item?.label && Array.isArray(item?.embeddings) && item.embeddings.length) {
					await $fetch('/api/droidcam/objects', {
						method: 'POST',
						body: {
							label: item.label,
							categoryTag: item.categoryTag || 'Imported Model',
							cocoClassHint: item.cocoClassHint || '',
							embeddings: item.embeddings,
							thumbnailDataUrl: item.thumbnailDataUrl,
						},
					});
					count++;
				}
			}
			toast.add({ title: `${count} model benda diimpor`, color: 'emerald' });
			await loadRegistry();
		} catch (err: any) {
			toast.add({ title: 'Format JSON model benda tidak valid', description: err?.message, color: 'red' });
		} finally {
			trainingBusy.value = false;
			input.value = '';
		}
	}

	async function saveAiConfig() {
		savingConfig.value = true;
		try {
			await $fetch('/api/droidcam/ai-config', {
				method: 'PUT',
				body: {
					customModelLabel: configForm.customModelLabel,
					faceThreshold: Number(configForm.faceThreshold),
					detectorInputSize: Number(configForm.detectorInputSize),
					minScore: Number(configForm.minScore),
					cocoScoreThreshold: Number(configForm.cocoScoreThreshold),
					faceDetectorEngine: configForm.faceDetectorEngine,
					cocoModelBase: configForm.cocoModelBase,
					excludePersonInObjectMode: configForm.excludePersonInObjectMode,
					objectThreshold: Number(configForm.objectThreshold),
					ocrMinConfidence: Number(configForm.ocrMinConfidence),
					ocrIntervalMs: Number(configForm.ocrIntervalMs),
					ocrLanguages: configForm.ocrLanguages,
					absenceTimeoutMs: Number(configForm.absenceTimeoutMs),
				},
			});
			toast.add({ title: 'Parameter Akurasi AI tersimpan', color: 'emerald' });
		} catch (err: any) {
			toast.add({ title: 'Gagal menyimpan konfigurasi', description: err?.data?.error?.message || err?.message, color: 'red' });
		} finally {
			savingConfig.value = false;
		}
	}

	async function deleteProfile(id: string) {
		await $fetch(`/api/droidcam/faces/${id}`, { method: 'DELETE' });
		await loadRegistry();
	}

	async function deleteObjectProfile(id: string) {
		await $fetch(`/api/droidcam/objects/${id}`, { method: 'DELETE' });
		await loadRegistry();
	}

	async function seedDummyObjects() {
		trainingBusy.value = true;
		try {
			const res: any = await $fetch('/api/droidcam/objects/seed-dummy', { method: 'POST' });
			toast.add({
				title: `${res?.data?.seededCount || 6} Gambar Benda Dummy berhasil dimuat`,
				color: 'emerald',
			});
			await loadRegistry();
		} catch (err: any) {
			toast.add({ title: 'Gagal memuat gambar benda dummy', description: err?.message, color: 'red' });
		} finally {
			trainingBusy.value = false;
		}
	}

	onMounted(() => {
		loadRegistry();
	});
</script>
