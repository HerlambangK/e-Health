<template>
	<div class="p-4 sm:p-6 max-w-[1440px] mx-auto space-y-6">
		<!-- Header -->
		<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-gray-200 dark:border-gray-800">
			<div class="flex items-center gap-3">
				<UButton to="/cbt" icon="i-heroicons-arrow-left" color="gray" variant="ghost" size="sm" />
				<div>
					<h1 class="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
						Scorecard &amp; Pembahasan Interaktif
					</h1>
					<p class="text-xs text-gray-500">
						{{ resultData?.session?.packageTitle }} • Selesai pada {{ formatDateTime(resultData?.session?.submittedAt) }}
					</p>
				</div>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<UButton
					v-if="weakQuestionCount > 0"
					icon="i-heroicons-bolt"
					color="indigo"
					size="sm"
					:loading="startingRetry"
					@click="startSmartRetry"
				>
					Kerjakan Ulang Soal Salah / TKP &lt; 5 ({{ weakQuestionCount }})
				</UButton>
				<UButton to="/cbt" color="gray" variant="soft" size="sm">Kembali ke Hub CBT</UButton>
			</div>
		</div>

		<!-- Passing Grade Scorecard Summary -->
		<div v-if="scorecard" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
			<div class="p-4 rounded-xl border bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 space-y-1">
				<p class="text-xs text-gray-500">Status Ambang Batas</p>
				<UBadge :color="scorecard.passedPassingGrade ? 'emerald' : 'red'" variant="solid" size="md">
					{{ scorecard.passedPassingGrade ? 'LULUS AMBANG BATAS' : 'BELUM LULUS PG' }}
				</UBadge>
				<p class="text-[11px] text-gray-400 pt-1">
					Peringkat Nasional: <strong>#{{ ranking?.myRank || '-' }}</strong> / {{ ranking?.totalParticipants || 1 }}
				</p>
			</div>

			<div class="p-4 rounded-xl border bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 space-y-1">
				<p class="text-xs text-gray-500">Total Skor</p>
				<p class="text-2xl font-bold font-mono text-gray-900 dark:text-white">
					{{ scorecard.totalScore }} <span class="text-sm text-gray-400">/ 550</span>
				</p>
				<p class="text-[11px] text-gray-400">
					PG total: <strong class="text-gray-600 dark:text-gray-200">311</strong> •
					{{ scorecard.answeredCount }} / {{ scorecard.totalQuestions }} dijawab
				</p>
			</div>

			<div class="p-4 rounded-xl border bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 space-y-1">
				<p class="text-xs text-gray-500">Skor TWK</p>
				<p class="text-2xl font-bold font-mono" :class="scorecard.twkScore >= (scorecard.passingGradesUsed?.TWK || 0) ? 'text-emerald-600' : 'text-red-500'">
					{{ scorecard.twkScore }}
				</p>
				<p class="text-[11px] text-gray-400">PG: {{ scorecard.passingGradesUsed?.TWK ?? '-' }}</p>
			</div>

			<div class="p-4 rounded-xl border bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 space-y-1">
				<p class="text-xs text-gray-500">Skor TIU</p>
				<p class="text-2xl font-bold font-mono" :class="scorecard.tiuScore >= (scorecard.passingGradesUsed?.TIU || 0) ? 'text-emerald-600' : 'text-red-500'">
					{{ scorecard.tiuScore }}
				</p>
				<p class="text-[11px] text-gray-400">PG: {{ scorecard.passingGradesUsed?.TIU ?? '-' }}</p>
			</div>

			<div class="p-4 rounded-xl border bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 space-y-1">
				<p class="text-xs text-gray-500">Skor TKP</p>
				<p class="text-2xl font-bold font-mono" :class="scorecard.tkpScore >= (scorecard.passingGradesUsed?.TKP || 0) ? 'text-emerald-600' : 'text-red-500'">
					{{ scorecard.tkpScore }}
				</p>
				<p class="text-[11px] text-gray-400">PG: {{ scorecard.passingGradesUsed?.TKP ?? '-' }}</p>
			</div>
		</div>

		<!-- Official SKD CPNS 2026 Passing Grade -->
		<div
			v-if="scorecard && cat2026General"
			class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-4"
		>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div>
					<h3 class="text-sm font-bold text-gray-900 dark:text-white">
						Ambang Batas Resmi SKD CPNS 2026
					</h3>
					<p class="text-[11px] text-gray-500">
						{{ REGULATION }} • 110 soal • 100 menit • skor maksimal 550
					</p>
				</div>
				<UBadge :color="cat2026General.passed ? 'emerald' : 'red'" variant="solid" size="sm">
					{{ cat2026General.passed ? 'MEMENUHI AMBANG BATAS UMUM' : 'BELUM MEMENUHI AMBANG BATAS UMUM' }}
				</UBadge>
			</div>

			<div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
				<div
					v-for="sub in cat2026General.subtests"
					:key="sub.key"
					class="p-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-800/40"
				>
					<p class="text-gray-500">{{ sub.key }} • PG {{ sub.passingGrade }}</p>
					<p class="text-xl font-bold font-mono" :class="sub.passed ? 'text-emerald-600' : 'text-red-500'">
						{{ sub.score }}
					</p>
					<p class="text-[11px] text-gray-400">
						{{ sub.passed ? 'Lolos subtes' : `Kurang ${sub.missing} poin` }}
					</p>
				</div>
				<div class="p-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-800/40">
					<p class="text-gray-500">Total • PG 311</p>
					<p class="text-xl font-bold font-mono" :class="cat2026General.totalPassed ? 'text-emerald-600' : 'text-red-500'">
						{{ cat2026General.totalScore }}
					</p>
					<p class="text-[11px] text-gray-400">
						{{ cat2026General.totalPassed ? 'Lolos kumulatif' : `Kurang ${cat2026General.missingTotal} poin` }}
					</p>
				</div>
			</div>

			<div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
				<div
					v-for="rule in cat2026Special"
					:key="rule.jalur"
					class="p-3 rounded-lg border border-gray-200 dark:border-gray-800 space-y-1"
				>
					<div class="flex items-center justify-between gap-2">
						<span class="font-semibold text-gray-800 dark:text-gray-200">{{ rule.label }}</span>
						<UBadge :color="rule.passed ? 'emerald' : 'gray'" variant="subtle" size="xs">
							{{ rule.passed ? 'Memenuhi' : 'Belum' }}
						</UBadge>
					</div>
					<p class="text-gray-500">
						Minimal total <strong>{{ rule.minTotalScore }}</strong> dan TIU
						<strong>{{ rule.minTiuScore }}</strong>. Skor Anda: total
						<strong>{{ rule.totalScore }}</strong>, TIU <strong>{{ rule.tiuScore }}</strong>.
					</p>
					<p class="text-[11px]" :class="rule.passed ? 'text-emerald-600' : 'text-amber-600'">
						{{ rule.note }}
					</p>
				</div>
			</div>
		</div>

		<!-- Kraepelin Metrics (when present) -->
		<div
			v-if="scorecard?.kraepelinSummary"
			class="bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs"
		>
			<div>
				<p class="text-gray-500">Kecepatan (Terisi)</p>
				<p class="text-lg font-bold font-mono">{{ scorecard.kraepelinSummary.totalAnswered }} digit</p>
			</div>
			<div>
				<p class="text-gray-500">Ketelitian Benar</p>
				<p class="text-lg font-bold font-mono text-emerald-600">{{ scorecard.kraepelinSummary.totalCorrect }} ({{ scorecard.kraepelinSummary.accuracyPercent }}%)</p>
			</div>
			<div>
				<p class="text-gray-500">Konsistensi (StdDev)</p>
				<p class="text-lg font-bold font-mono">{{ scorecard.kraepelinSummary.consistencyStdDev }}</p>
			</div>
			<div>
				<p class="text-gray-500">Evaluasi</p>
				<p class="font-semibold">{{ scorecard.kraepelinSummary.accuracyPercent >= 85 ? 'Stabil & Akurat' : 'Perlu Latihan Tempo' }}</p>
			</div>
		</div>

		<!-- Heatmap & BKN Tie-Breaker Leaderboard -->
		<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
			<!-- Topic Mastery Heatmap -->
			<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3">
				<h3 class="text-sm font-bold text-gray-900 dark:text-white">
					Peta Kelemahan Topik (Topic Mastery Heatmap)
				</h3>
				<div class="space-y-2.5">
					<div v-for="t in scorecard?.topicBreakdown || []" :key="`${t.subtest}_${t.topic}`" class="space-y-1 text-xs">
						<div class="flex items-center justify-between">
							<span class="font-medium text-gray-700 dark:text-gray-200">
								<UBadge color="gray" variant="soft" size="xs" class="mr-1">{{ t.subtest }}</UBadge>
								{{ t.topic }}
							</span>
							<span class="font-mono font-bold">{{ t.accuracyPercent }}% ({{ t.earnedScore }}/{{ t.maxScore }})</span>
						</div>
						<div class="w-full h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
							<div
								class="h-full rounded-full transition-all"
								:class="t.accuracyPercent >= 80 ? 'bg-emerald-500' : t.accuracyPercent >= 50 ? 'bg-amber-400' : 'bg-red-500'"
								:style="{ width: `${t.accuracyPercent}%` }"
							/>
						</div>
					</div>
				</div>
			</div>

			<!-- Tie-Breaker Ranking Table -->
			<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3">
				<div class="flex items-center justify-between">
					<h3 class="text-sm font-bold text-gray-900 dark:text-white">
						Peringkat Tie-Breaker Resmi (Total → TKP → TIU → TWK)
					</h3>
				</div>
				<div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800 max-h-[260px]">
					<table class="w-full text-xs text-left">
						<thead class="bg-gray-50 dark:bg-gray-800/80 text-gray-500">
							<tr>
								<th class="px-3 py-2">#</th>
								<th class="px-3 py-2">Peserta</th>
								<th class="px-3 py-2">TKP</th>
								<th class="px-3 py-2">TIU</th>
								<th class="px-3 py-2">TWK</th>
								<th class="px-3 py-2">Total</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-gray-100 dark:divide-gray-800">
							<tr v-for="(r, idx) in ranking?.leaderboard || []" :key="r.sessionId">
								<td class="px-3 py-2 font-bold">{{ idx + 1 }}</td>
								<td class="px-3 py-2">{{ r.userName }}</td>
								<td class="px-3 py-2 font-mono">{{ r.tkpScore }}</td>
								<td class="px-3 py-2 font-mono">{{ r.tiuScore }}</td>
								<td class="px-3 py-2 font-mono">{{ r.twkScore }}</td>
								<td class="px-3 py-2 font-mono font-bold">{{ r.totalScore }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>
		</div>

		<!-- Smart Filters & Pembahasan Cards -->
		<div class="space-y-4">
			<div class="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4">
				<div class="flex flex-wrap items-center gap-1.5">
					<UButton
						v-for="f in filterOptions"
						:key="f.value"
						size="xs"
						:color="reviewFilter === f.value ? 'emerald' : 'gray'"
						:variant="reviewFilter === f.value ? 'solid' : 'soft'"
						@click="reviewFilter = f.value"
					>
						{{ f.label }}
					</UButton>
				</div>
				<span class="text-xs text-gray-500">Menampilkan {{ filteredItems.length }} soal</span>
			</div>

			<div
				v-for="item in filteredItems"
				:key="item._id"
				class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-5 space-y-4"
			>
				<div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 dark:border-gray-800 pb-3">
					<div class="flex items-center gap-2">
						<span class="px-2.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 font-bold text-xs">No. {{ item.questionNumber }}</span>
						<UBadge color="emerald" variant="subtle" size="xs">{{ item.subtest }}</UBadge>
						<span class="text-xs text-gray-500">{{ item.topic }}</span>
					</div>
					<div class="flex items-center gap-2">
						<UBadge :color="item.isMaximal ? 'emerald' : item.isAnswered ? 'amber' : 'gray'" variant="solid" size="xs">
							+{{ item.earnedScore }} / {{ item.maxScore }} Poin
						</UBadge>
						<UButton
							size="2xs"
							color="gray"
							variant="ghost"
							icon="i-heroicons-exclamation-triangle"
							@click="openReportModal(item)"
						>
							Laporkan Soal
						</UButton>
					</div>
				</div>

				<p class="text-sm text-gray-900 dark:text-white leading-relaxed font-medium whitespace-pre-line">
					{{ item.stem }}
				</p>

				<div
					v-if="item.stemSvg"
					class="p-4 rounded-xl bg-white border border-gray-200 overflow-x-auto flex justify-center"
					v-html="item.stemSvg"
				/>

				<!-- Options + Keys + TKP Weights -->
				<div v-if="item.options?.length" class="space-y-2 text-xs">
					<div
						v-for="opt in item.options"
						:key="opt.id"
						class="p-3 rounded-lg border flex flex-col gap-1"
						:class="reviewOptionClass(item, opt.id)"
					>
						<div class="flex items-center justify-between gap-2">
							<div class="flex items-center gap-2">
								<strong class="mr-1">{{ opt.id }}.</strong>
								<div
									v-if="opt.svg"
									class="p-1.5 rounded bg-white border border-gray-200 shrink-0"
									v-html="opt.svg"
								/>
								<span>{{ opt.text }}</span>
							</div>
							<div class="flex items-center gap-1.5 shrink-0">
								<UBadge v-if="item.userAnswer?.selectedOptionId === opt.id" color="blue" variant="solid" size="xs">
									Jawaban Anda
								</UBadge>
								<UBadge v-if="item.correctOptionId === opt.id" color="emerald" variant="solid" size="xs">
									Kunci Benar
								</UBadge>
								<UBadge v-if="item.questionType === 'MCQ_WEIGHTED' && item.optionWeights" color="indigo" variant="subtle" size="xs">
									{{ item.optionWeights[opt.id] ?? 0 }} Poin
								</UBadge>
							</div>
						</div>
						<p v-if="item.optionRationale?.[opt.id]" class="text-[11px] text-gray-600 dark:text-gray-400">
							{{ item.optionRationale[opt.id] }}
						</p>
					</div>
				</div>

				<!-- Structured Explanation Blocks -->
				<div v-if="item.explanationBlocks" class="space-y-2.5 pt-2 text-xs">
					<div v-if="item.explanationBlocks.mainExplanation" class="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
						<p class="font-bold text-emerald-800 dark:text-emerald-300 mb-1">Konsep &amp; Pembahasan Utama:</p>
						<p class="text-gray-700 dark:text-gray-200 leading-relaxed">{{ item.explanationBlocks.mainExplanation }}</p>
					</div>
					<div v-if="item.explanationBlocks.distractorNote" class="p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
						<p class="font-bold text-amber-800 dark:text-amber-300 mb-1">Analisis Pengecoh (Distractor Note):</p>
						<p class="text-gray-700 dark:text-gray-200">{{ item.explanationBlocks.distractorNote }}</p>
					</div>
					<div v-if="item.explanationBlocks.quickTrick" class="p-3 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
						<p class="font-bold text-indigo-800 dark:text-indigo-300 mb-1">Trik Cepat / Kata Kunci:</p>
						<p class="text-gray-700 dark:text-gray-200">{{ item.explanationBlocks.quickTrick }}</p>
					</div>

					<div v-if="item.linkedMaterial" class="flex justify-end">
						<UButton
							size="xs"
							color="primary"
							variant="soft"
							icon="i-heroicons-book-open"
							@click="openMaterialDrawer(item.linkedMaterial)"
						>
							Baca Materi Terkait: {{ item.linkedMaterial.title }}
						</UButton>
					</div>
				</div>
			</div>
		</div>

		<!-- Material Slide-over Drawer -->
		<USlideover v-model="materialDrawerOpen">
			<div v-if="activeMaterial" class="p-5 space-y-4 h-full overflow-y-auto">
				<div class="flex items-start justify-between gap-2 pb-3 border-b border-gray-200 dark:border-gray-800">
					<div>
						<UBadge color="emerald" variant="subtle" size="xs">{{ activeMaterial.category }} • {{ activeMaterial.topic }}</UBadge>
						<h3 class="text-base font-bold mt-1">{{ activeMaterial.title }}</h3>
						<p class="text-[11px] font-mono text-gray-400">{{ activeMaterial.fileName }}</p>
					</div>
					<UButton color="gray" variant="ghost" icon="i-heroicons-x-mark" @click="materialDrawerOpen = false" />
				</div>
				<p class="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
					{{ activeMaterial.contentSummary }}
				</p>
				<div v-if="activeMaterial.keyPoints?.length" class="space-y-1.5 text-xs">
					<p class="font-bold text-gray-900 dark:text-white">Poin Kunci:</p>
					<ul class="list-disc list-inside space-y-1 text-gray-600 dark:text-gray-300">
						<li v-for="(kp, idx) in activeMaterial.keyPoints" :key="idx">{{ kp }}</li>
					</ul>
				</div>
				<UButton
					tag="a"
					:href="`/api/cbt/materials/${activeMaterial._id}/file`"
					target="_blank"
					block
					color="primary"
					size="sm"
					icon="i-heroicons-document-arrow-down"
				>
					Buka Dokumen PDF Lengkap
				</UButton>
			</div>
		</USlideover>

		<!-- Report Issue Modal -->
		<UModal v-model="reportModal.isOpen">
			<UCard>
				<template #header>
					<h3 class="text-base font-bold">Laporkan Masalah Soal No. {{ reportModal.question?.questionNumber }}</h3>
				</template>
				<div class="space-y-3 text-xs">
					<USelect
						v-model="reportModal.category"
						:options="[
							{ label: 'Kunci Salah', value: 'KUNCI_SALAH' },
							{ label: 'Soal / Gambar Tidak Jelas', value: 'GAMBAR_TIDAK_JELAS' },
							{ label: 'Typo / Salah Ketik', value: 'TYPO' },
							{ label: 'Pembahasan Kurang Lengkap', value: 'PEMBAHASAN_KURANG_LENGKAP' },
						]"
						size="xs"
					/>
					<UTextarea v-model="reportModal.notes" placeholder="Jelaskan kendala pada soal ini..." :rows="3" size="xs" />
				</div>
				<template #footer>
					<div class="flex justify-end gap-2">
						<UButton color="gray" variant="soft" size="xs" @click="reportModal.isOpen = false">Batal</UButton>
						<UButton color="amber" size="xs" :loading="reportModal.saving" @click="submitIssueReport">Kirim Laporan</UButton>
					</div>
				</template>
			</UCard>
		</UModal>
	</div>
</template>

<script setup lang="ts">
	import {
		CAT_2026_REGULATION,
		CAT_2026_SPECIAL_JALUR,
		evaluateCat2026,
	} from '~/utils/cat-cpns-2026';

	useHead({ title: 'Scorecard & Pembahasan CBT - e-Health' });

	const route = useRoute();
	const router = useRouter();
	const toast = useToast();
	const sessionId = computed(() => String(route.params.sessionId));

	const resultData = ref<any>(null);
	const reviewFilter = ref('all');
	const startingRetry = ref(false);
	const materialDrawerOpen = ref(false);
	const activeMaterial = ref<any>(null);
	const reportModal = reactive({
		isOpen: false,
		question: null as any,
		category: 'KUNCI_SALAH',
		notes: '',
		saving: false,
	});

	const scorecard = computed(() => resultData.value?.scorecard || null);
	const ranking = computed(() => resultData.value?.ranking || null);
	const weakQuestionCount = computed(() => scorecard.value?.weakQuestionIds?.length || 0);

	const REGULATION = CAT_2026_REGULATION;

	const cat2026General = computed(() => {
		if (!scorecard.value) return null;
		return evaluateCat2026({
			twk: scorecard.value.twkScore,
			tiu: scorecard.value.tiuScore,
			tkp: scorecard.value.tkpScore,
		});
	});

	const cat2026Special = computed(() => {
		if (!scorecard.value) return [];
		return CAT_2026_SPECIAL_JALUR.map((rule) => {
			const evaluation = evaluateCat2026(
				{
					twk: scorecard.value.twkScore,
					tiu: scorecard.value.tiuScore,
					tkp: scorecard.value.tkpScore,
				},
				rule.key,
			);
			const note = evaluation.passed
				? 'Skor memenuhi syarat jalur ini.'
				: [
						evaluation.missingTotal > 0
							? `kurang ${evaluation.missingTotal} poin kumulatif`
							: '',
						evaluation.missingTiu > 0
							? `kurang ${evaluation.missingTiu} poin TIU`
							: '',
					]
						.filter(Boolean)
						.join(' dan ');
			return {
				...rule,
				jalur: rule.key,
				passed: evaluation.passed,
				totalScore: evaluation.totalScore,
				tiuScore: scorecard.value.tiuScore,
				note: note || 'Syarat jalur khusus terpenuhi.',
			};
		});
	});

	const filterOptions = [
		{ label: 'Semua', value: 'all' },
		{ label: 'Salah / Poin < 5', value: 'weak' },
		{ label: 'Benar / Maksimal', value: 'maximal' },
		{ label: 'Kosong', value: 'blank' },
		{ label: 'TKP Poin Menengah (3-4)', value: 'tkp_mid' },
		{ label: 'TKP Poin Rendah (1-2)', value: 'tkp_low' },
	];

	const filteredItems = computed(() => {
		const list = resultData.value?.items || [];
		return list.filter((item: any) => {
			if (reviewFilter.value === 'weak') return !item.isMaximal;
			if (reviewFilter.value === 'maximal') return item.isMaximal;
			if (reviewFilter.value === 'blank') return !item.isAnswered;
			if (reviewFilter.value === 'tkp_mid') return item.subtest === 'TKP' && item.earnedScore >= 3 && item.earnedScore <= 4;
			if (reviewFilter.value === 'tkp_low') return item.subtest === 'TKP' && item.earnedScore >= 1 && item.earnedScore <= 2;
			return true;
		});
	});

	function formatDateTime(val?: string) {
		if (!val) return '-';
		return new Date(val).toLocaleString('id-ID');
	}

	function reviewOptionClass(item: any, optId: string) {
		const isSelected = item.userAnswer?.selectedOptionId === optId;
		const isKey = item.correctOptionId === optId;
		if (isKey) return 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30';
		if (isSelected && !item.isMaximal) return 'border-red-400 bg-red-50/70 dark:bg-red-950/30';
		return 'border-gray-200 dark:border-gray-800';
	}

	function openMaterialDrawer(mat: any) {
		activeMaterial.value = mat;
		materialDrawerOpen.value = true;
	}

	function openReportModal(item: any) {
		reportModal.question = item;
		reportModal.notes = '';
		reportModal.isOpen = true;
	}

	async function submitIssueReport() {
		if (!reportModal.notes.trim()) return;
		reportModal.saving = true;
		try {
			await $fetch('/api/cbt/issues', {
				method: 'POST',
				body: {
					questionId: reportModal.question._id,
					sessionId: sessionId.value,
					category: reportModal.category,
					notes: reportModal.notes,
				},
			});
			toast.add({ title: 'Laporan soal terkirim ke Tim CMS', color: 'emerald' });
			reportModal.isOpen = false;
		} catch (err: any) {
			toast.add({ title: 'Gagal mengirim laporan', description: err?.message, color: 'red' });
		} finally {
			reportModal.saving = false;
		}
	}

	async function startSmartRetry() {
		startingRetry.value = true;
		try {
			const res: any = await $fetch('/api/cbt/sessions/start', {
				method: 'POST',
				body: { smartRetryFromSessionId: sessionId.value },
			});
			if (res?.data?._id) {
				await router.push(`/cbt/exam/${res.data._id}`);
			}
		} catch (err: any) {
			toast.add({
				title: 'Gagal memulai Smart Retry',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			startingRetry.value = false;
		}
	}

	onMounted(async () => {
		try {
			const res: any = await $fetch(`/api/cbt/sessions/${sessionId.value}/result`);
			resultData.value = res?.data || null;
		} catch (err: any) {
			toast.add({
				title: 'Gagal memuat hasil ujian',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		}
	});
</script>
