<template>
	<UModal v-model="open" :ui="{ width: 'sm:max-w-2xl' }">
		<UCard v-if="target">
			<template #header>
				<div class="flex items-center justify-between gap-3">
					<div class="flex items-center gap-2.5">
						<UIcon name="i-heroicons-shield-exclamation" class="w-5 h-5 text-amber-500" />
						<div>
							<h3 class="text-base font-bold text-gray-900 dark:text-white">
								Security Configuration Assessment — {{ target.cameraName || target.ipAddress }}
							</h3>
							<p class="text-xs font-mono text-gray-500">
								{{ target.ipAddress }} • {{ target.manufacturer || target.vendor || 'Unknown' }}
							</p>
						</div>
					</div>
					<div class="flex items-center gap-2">
						<NetworkCctvSecuritySeverityBadge
							:severity="target.securityAssessment?.overallSeverity || 'Informational'"
						/>
						<UButton color="gray" variant="ghost" icon="i-heroicons-x-mark" @click="open = false" />
					</div>
				</div>
			</template>

			<div class="space-y-4 max-h-[65vh] overflow-y-auto pr-1 text-xs">
				<div
					v-if="target.cctvIndicators?.length"
					class="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-1"
				>
					<p class="font-semibold text-emerald-800 dark:text-emerald-300">
						Indikator Identifikasi ({{ target.confidenceLevel || 'CCTV' }} • Skor {{ target.cctvScore ?? '-' }}/100):
					</p>
					<ul class="list-disc list-inside text-emerald-700 dark:text-emerald-200 space-y-0.5">
						<li v-for="(ind, i) in target.cctvIndicators" :key="i">{{ ind }}</li>
					</ul>
				</div>

				<div v-if="!findings.length" class="p-6 text-center text-gray-400">
					Belum ada temuan keamanan tercatat. Jalankan ulang Network Scan atau Autonomous Discovery.
				</div>

				<div
					v-for="(f, idx) in findings"
					:key="idx"
					class="p-3.5 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/60 space-y-2"
				>
					<div class="flex items-center justify-between gap-2">
						<p class="font-bold text-gray-900 dark:text-white">
							{{ f.title }}
						</p>
						<NetworkCctvSecuritySeverityBadge :severity="f.severity" />
					</div>
					<p class="text-gray-600 dark:text-gray-300 leading-relaxed">
						{{ f.description }}
					</p>
					<div class="p-2.5 rounded-lg bg-white dark:bg-gray-950 border border-gray-100 dark:border-gray-800">
						<span class="font-semibold text-emerald-600 dark:text-emerald-400">Rekomendasi Mitigasi: </span>
						<span class="text-gray-700 dark:text-gray-300">{{ f.remediation }}</span>
					</div>
				</div>
			</div>

			<template #footer>
				<div class="flex justify-between items-center text-[11px] text-gray-400">
					<span>Pemeriksaan bersifat non-destruktif &amp; tanpa brute-force.</span>
					<UButton color="gray" variant="soft" size="xs" @click="open = false">Tutup</UButton>
				</div>
			</template>
		</UCard>
	</UModal>
</template>

<script setup lang="ts">
	import NetworkCctvSecuritySeverityBadge from './SecuritySeverityBadge.vue';

	interface Props {
		modelValue: boolean;
		target: any;
	}
	const props = defineProps<Props>();
	const emit = defineEmits<{ (e: 'update:modelValue', v: boolean): void }>();

	const open = computed({
		get: () => props.modelValue,
		set: (v) => emit('update:modelValue', v),
	});

	const findings = computed(() => props.target?.securityAssessment?.findings || []);
</script>
