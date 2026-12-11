<template>
	<div class="bg-[#0f172a] border border-slate-800 rounded-2xl p-4 space-y-3 text-xs shadow-xl">
		<div class="flex items-center justify-between gap-2">
			<h3 class="font-bold text-slate-200">Training Model AI (Input /cam)</h3>
			<div class="flex items-center gap-1 rounded-lg bg-slate-950 p-0.5 border border-slate-800">
				<button
					type="button"
					class="px-2.5 py-1 rounded-md text-[10px] font-bold transition-all"
					:class="mode === 'face' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'"
					@click="mode = 'face'"
				>
					Wajah ({{ profiles.length }})
				</button>
				<button
					type="button"
					class="px-2.5 py-1 rounded-md text-[10px] font-bold transition-all"
					:class="mode === 'object' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'"
					@click="mode = 'object'"
				>
					Benda ({{ objectProfiles.length }})
				</button>
			</div>
		</div>

		<!-- FACE TRAINING TAB -->
		<template v-if="mode === 'face'">
			<div class="space-y-2">
				<input
					v-model="labelInput"
					type="text"
					placeholder="Nama / Label Wajah (mis: Dr. Budi)"
					class="w-full min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-emerald-500"
				/>
				<input
					v-model="roleTagInput"
					type="text"
					placeholder="Kategori (Dokter / Staf / Tamu)"
					class="w-full min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-emerald-500"
				/>

				<div class="space-y-1.5">
					<p class="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
						Sudut Latihan (multi-angle)
					</p>
					<div class="grid grid-cols-3 gap-1.5">
						<button
							v-for="option in poseOptions"
							:key="option.value"
							type="button"
							:disabled="busy"
							class="py-1.5 rounded-lg border text-[10px] font-bold transition-all disabled:opacity-40"
							:class="
								pose === option.value
									? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
									: 'bg-slate-950 border-slate-700 text-slate-400 hover:text-white'
							"
							@click="pose = option.value"
						>
							{{ option.label }}
						</button>
					</div>
					<div
						class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-[10px]"
						:class="
							directionMatches
								? 'bg-emerald-500/10 border-emerald-500/40'
								: 'bg-slate-950 border-slate-800'
						"
					>
						<span class="text-slate-400">Arah wajah terdeteksi</span>
						<strong :class="directionMatches ? 'text-emerald-300' : 'text-amber-300'">
							{{ directionLabel }}
						</strong>
					</div>
					<p class="text-[10px] text-slate-500 leading-relaxed">
						Capture 3 sampel per sudut. Ulangi untuk <strong>Depan</strong>,
						<strong>Kanan</strong>, dan <strong>Kiri</strong> agar pengenalan wajah
						lebih stabil dari berbagai arah.
					</p>
				</div>

				<button
					type="button"
					:disabled="busy || !streamReady"
					class="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-xs transition-all"
					@click="handleCaptureClick"
				>
					{{ busy ? 'Mengekstrak 128-D Descriptor...' : `Capture Hadap ${poseLabel} (3 Sampel Live)` }}
				</button>

				<label
					v-if="allowUpload"
					class="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs text-center block cursor-pointer"
				>
					Atau Upload Foto Wajah
					<input type="file" accept="image/*" class="hidden" @change="handleFileChange" />
				</label>
			</div>

			<div class="space-y-1.5 max-h-36 overflow-y-auto pt-2 border-t border-slate-800">
				<div v-if="!profiles.length" class="text-[11px] text-slate-500 text-center py-2">
					Belum ada wajah dilatih.
				</div>
				<div
					v-for="prof in profiles"
					:key="prof._id"
					class="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-950/70 border border-slate-800"
				>
					<div class="min-w-0">
						<p class="font-semibold text-white truncate">{{ prof.label }}</p>
						<p class="text-[10px] text-slate-400">{{ prof.roleTag }} • {{ prof.sampleCount }} sampel</p>
					</div>
					<button
						type="button"
						class="text-red-400 hover:text-red-300 p-1 shrink-0"
						title="Hapus model wajah"
						@click="$emit('delete-profile', prof._id)"
					>
						<UIcon name="i-heroicons-trash" class="w-3.5 h-3.5" />
					</button>
				</div>
			</div>
		</template>

		<!-- OBJECT TRAINING TAB -->
		<template v-else>
			<div class="space-y-2">
				<input
					v-model="objectLabelInput"
					type="text"
					placeholder="Nama Benda (mis: Stetoskop / Laptop Poli)"
					class="w-full min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-cyan-500"
				/>
				<input
					v-model="objectCatInput"
					type="text"
					placeholder="Kategori (Alat Medis / Elektronik / Inventaris)"
					class="w-full min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-cyan-500"
				/>
				<button
					type="button"
					:disabled="busy || !streamReady"
					class="w-full py-2.5 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white font-bold text-xs transition-all"
					@click="handleCaptureObjectClick"
				>
					{{ busy ? 'Merekam Fitur Benda...' : 'Capture & Train Benda (3 Sampel Live)' }}
				</button>

				<label
					v-if="allowUpload"
					class="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs text-center block cursor-pointer"
				>
					Atau Upload Foto Benda (bisa banyak foto)
					<input
						type="file"
						accept="image/*"
						multiple
						class="hidden"
						:disabled="busy"
						@change="handleObjectFileChange"
					/>
				</label>
			</div>

			<div class="space-y-1.5 max-h-36 overflow-y-auto pt-2 border-t border-slate-800">
				<div v-if="!objectProfiles.length" class="text-[11px] text-slate-500 text-center py-2">
					Belum ada benda khusus dilatih.
				</div>
				<div
					v-for="obj in objectProfiles"
					:key="obj._id"
					class="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-950/70 border border-slate-800"
				>
					<div class="flex items-center gap-2 min-w-0">
						<img
							v-if="obj.thumbnailDataUrl"
							:src="obj.thumbnailDataUrl"
							alt="thumb"
							class="w-7 h-7 rounded object-cover border border-slate-700 shrink-0"
						/>
						<div class="min-w-0">
							<p class="font-semibold text-white truncate">{{ obj.label }}</p>
							<p class="text-[10px] text-slate-400">
								{{ obj.categoryTag }} {{ obj.cocoClassHint ? `• ${obj.cocoClassHint}` : '' }}
							</p>
						</div>
					</div>
					<button
						type="button"
						class="text-red-400 hover:text-red-300 p-1 shrink-0"
						title="Hapus model benda"
						@click="$emit('delete-object', obj._id)"
					>
						<UIcon name="i-heroicons-trash" class="w-3.5 h-3.5" />
					</button>
				</div>
			</div>
		</template>

		<p class="text-[11px] text-slate-400 text-center pt-1 border-t border-slate-800/80">
			Upload dataset &amp; kalibrasi akurasi tersedia di
			<NuxtLink to="/admin/ai-models" class="text-emerald-400 hover:underline font-semibold">Dashboard Model AI</NuxtLink>.
		</p>
	</div>
</template>

<script setup lang="ts">
	import type { FaceHeadDirection } from '~/utils/face-recognition';

	interface Props {
		profiles: any[];
		objectProfiles?: any[];
		busy: boolean;
		streamReady: boolean;
		allowUpload?: boolean;
		faceDirection?: FaceHeadDirection | null;
	}
	const props = withDefaults(defineProps<Props>(), {
		objectProfiles: () => [],
		allowUpload: false,
		faceDirection: null,
	});

	const emit = defineEmits<{
		(
			e: 'capture-train',
			payload: { label: string; roleTag: string; pose: FaceHeadDirection },
			done: (ok: boolean) => void,
		): void;
		(e: 'upload-train', payload: { label: string; roleTag: string; file: File }, done: (ok: boolean) => void): void;
		(e: 'delete-profile', id: string): void;
		(e: 'capture-train-object', payload: { label: string; categoryTag: string }, done: (ok: boolean) => void): void;
		(
			e: 'upload-object',
			payload: { label: string; categoryTag: string; file: File },
			done: (ok: boolean) => void,
		): void;
		(e: 'delete-object', id: string): void;
	}>();

	const poseOptions: Array<{ value: FaceHeadDirection; label: string }> = [
		{ value: 'depan', label: 'Hadap Depan' },
		{ value: 'kanan', label: 'Hadap Kanan' },
		{ value: 'kiri', label: 'Hadap Kiri' },
	];

	const mode = ref<'face' | 'object'>('face');
	const pose = ref<FaceHeadDirection>('depan');
	const labelInput = ref('');
	const roleTagInput = ref('Staf / Dokter');
	const objectLabelInput = ref('');
	const objectCatInput = ref('Benda / Inventaris');

	const poseLabel = computed(() => {
		if (pose.value === 'kanan') return 'Kanan';
		if (pose.value === 'kiri') return 'Kiri';
		return 'Depan';
	});

	const directionLabel = computed(() => {
		if (!props.faceDirection) return 'Belum terdeteksi';
		if (props.faceDirection === 'kanan') return 'Hadap Kanan';
		if (props.faceDirection === 'kiri') return 'Hadap Kiri';
		return 'Hadap Depan';
	});

	const directionMatches = computed(
		() => Boolean(props.faceDirection) && props.faceDirection === pose.value,
	);

	function handleCaptureClick() {
		emit(
			'capture-train',
			{ label: labelInput.value, roleTag: roleTagInput.value, pose: pose.value },
			(ok: boolean) => {
				if (ok) labelInput.value = '';
			},
		);
	}

	function handleCaptureObjectClick() {
		emit(
			'capture-train-object',
			{ label: objectLabelInput.value, categoryTag: objectCatInput.value },
			(ok: boolean) => {
				if (ok) objectLabelInput.value = '';
			},
		);
	}

	function handleFileChange(ev: Event) {
		const input = ev.target as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		emit(
			'upload-train',
			{ label: labelInput.value, roleTag: roleTagInput.value, file },
			(ok: boolean) => {
				if (ok) labelInput.value = '';
				input.value = '';
			},
		);
	}

	async function handleObjectFileChange(ev: Event) {
		const input = ev.target as HTMLInputElement;
		const files = Array.from(input.files || []);
		if (!files.length) return;
		const label = objectLabelInput.value;
		const categoryTag = objectCatInput.value;
		let successCount = 0;

		for (const file of files) {
			await new Promise<void>((resolve) => {
				emit(
					'upload-object',
					{ label, categoryTag, file },
					(ok: boolean) => {
						if (ok) successCount++;
						resolve();
					},
				);
			});
		}

		if (successCount > 0) objectLabelInput.value = '';
		input.value = '';
	}
</script>
