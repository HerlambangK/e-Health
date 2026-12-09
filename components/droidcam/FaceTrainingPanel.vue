<template>
	<div class="bg-[#0f172a] border border-slate-800 rounded-2xl p-4 space-y-3 text-xs shadow-xl">
		<div class="flex items-center justify-between gap-2">
			<h3 class="font-bold text-slate-200">Training Model Wajah (FaceJS)</h3>
			<span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[10px] shrink-0">
				{{ profiles.length }} Profil
			</span>
		</div>

		<div class="space-y-2">
			<input
				v-model="labelInput"
				type="text"
				placeholder="Nama / Label (mis: Dr. Budi)"
				class="w-full min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-emerald-500"
			/>
			<input
				v-model="roleTagInput"
				type="text"
				placeholder="Kategori (Dokter / Staf / Tamu)"
				class="w-full min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs placeholder-slate-500 focus:outline-none focus:border-emerald-500"
			/>
			<button
				type="button"
				:disabled="busy || !streamReady"
				class="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-xs transition-all"
				@click="handleCaptureClick"
			>
				{{ busy ? 'Mengekstrak 128-D Descriptor...' : 'Capture & Train Wajah (3 Sampel Live)' }}
			</button>

			<label class="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs text-center block cursor-pointer">
				Atau Upload Foto untuk Training
				<input type="file" accept="image/*" class="hidden" @change="handleFileChange" />
			</label>
		</div>

		<div class="space-y-1.5 max-h-40 overflow-y-auto pt-2 border-t border-slate-800">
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
	</div>
</template>

<script setup lang="ts">
	interface Props {
		profiles: any[];
		busy: boolean;
		streamReady: boolean;
	}
	defineProps<Props>();

	const emit = defineEmits<{
		(e: 'capture-train', payload: { label: string; roleTag: string }, done: (ok: boolean) => void): void;
		(e: 'upload-train', payload: { label: string; roleTag: string; file: File }, done: (ok: boolean) => void): void;
		(e: 'delete-profile', id: string): void;
	}>();

	const labelInput = ref('');
	const roleTagInput = ref('Staf / Dokter');

	function handleCaptureClick() {
		emit(
			'capture-train',
			{ label: labelInput.value, roleTag: roleTagInput.value },
			(ok: boolean) => {
				if (ok) labelInput.value = '';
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
</script>
