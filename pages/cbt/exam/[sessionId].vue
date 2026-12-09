<template>
	<div class="min-h-screen bg-gray-50 dark:bg-gray-950 select-none" @contextmenu.prevent>
		<!-- Tab Lock Overlay if another tab took session -->
		<div
			v-if="tabLockedByPeer"
			class="fixed inset-0 z-50 bg-gray-950/90 flex items-center justify-center p-6 text-center text-white"
		>
			<div class="max-w-md space-y-4 bg-gray-900 border border-gray-800 rounded-2xl p-6">
				<UIcon name="i-heroicons-lock-closed" class="w-12 h-12 text-amber-400 mx-auto" />
				<h2 class="text-lg font-bold">Sesi Ujian Dibuka di Tab Lain</h2>
				<p class="text-xs text-gray-300 leading-relaxed">
					Single-Tab Session Lock aktif untuk mencegah konflik penulisan jawaban ganda. Lanjutkan pengerjaan pada tab terbaru atau klik segarkan di tab ini.
				</p>
				<UButton color="emerald" size="sm" @click="reloadPage">Ambil Alih Tab Ini</UButton>
			</div>
		</div>

		<!-- Sticky Exam Header -->
		<header class="sticky top-0 z-30 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 px-4 py-3">
			<div class="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
				<div class="flex items-center gap-3">
					<UBadge color="emerald" variant="solid" size="sm">{{ currentQuestion?.subtest || sessionMeta?.program }}</UBadge>
					<div>
						<h1 class="text-sm sm:text-base font-bold text-gray-900 dark:text-white line-clamp-1">
							{{ sessionMeta?.packageTitle || 'Simulasi CAT' }}
						</h1>
						<p class="text-[11px] text-gray-500">
							Mode: <span class="font-mono">{{ sessionMeta?.timerMode }}</span> •
							Sync: <span :class="syncStatusColor" class="font-semibold">{{ syncStatusLabel }}</span>
							<span v-if="sessionMeta?.antiCheatViolations" class="text-red-500 ml-2 font-semibold">
								• Peringatan Fokus: {{ sessionMeta.antiCheatViolations }}/{{ sessionMeta.antiCheatMaxViolations }}
							</span>
						</p>
					</div>
				</div>

				<div class="flex items-center gap-2.5">
					<!-- Font size control -->
					<div class="hidden sm:inline-flex items-center rounded-lg border border-gray-200 dark:border-gray-700 p-0.5 text-[11px]">
						<button
							v-for="fs in [90, 100, 115, 130]"
							:key="fs"
							type="button"
							class="px-2 py-1 rounded font-mono"
							:class="fontScale === fs ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'text-gray-500'"
							@click="fontScale = fs"
						>
							{{ fs }}%
						</button>
					</div>

					<UButton size="xs" color="gray" variant="soft" icon="i-heroicons-arrows-pointing-out" @click="enterFullscreen">
						Fullscreen
					</UButton>

					<!-- Authoritative Countdown Timer -->
					<div
						class="px-3.5 py-1.5 rounded-lg font-mono text-sm font-bold border"
						:class="timerBadgeClasses"
					>
						{{ formattedRemainingTime }}
					</div>

					<UButton
						color="red"
						size="sm"
						icon="i-heroicons-check-circle"
						@click="confirmFinishOpen = true"
					>
						Selesai Ujian
					</UButton>
				</div>
			</div>
		</header>

		<!-- Main Exam Workspace -->
		<main v-if="currentQuestion" class="max-w-[1440px] mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-4 gap-5">
			<!-- Question Content Area (3 columns) -->
			<section class="lg:col-span-3 space-y-4">
				<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-5 space-y-5 shadow-sm">
					<div class="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-3">
						<div class="flex items-center gap-2">
							<span class="px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold text-xs">
								Soal No. {{ currentIndex + 1 }} / {{ questions.length }}
							</span>
							<span class="text-xs text-gray-500">{{ currentQuestion.topic }}</span>
						</div>
						<UBadge v-if="currentAnswer?.isDoubtful" color="amber" variant="subtle" size="xs">
							Ditandai Ragu-ragu
						</UBadge>
					</div>

					<!-- 1. SPLIT-SCREEN PASSAGE GROUP -->
					<div
						v-if="currentQuestion.questionType === 'PASSAGE_GROUP'"
						class="grid grid-cols-1 md:grid-cols-2 gap-5"
						:style="{ fontSize: `${fontScale}%` }"
					>
						<div class="p-4 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 max-h-[420px] overflow-y-auto space-y-2">
							<p class="text-[11px] font-bold uppercase tracking-wider text-emerald-600">Wacana / Reading Passage</p>
							<p class="leading-relaxed text-gray-800 dark:text-gray-200 whitespace-pre-line">
								{{ currentQuestion.passageText }}
							</p>
						</div>
						<div class="space-y-4">
							<p class="font-medium text-gray-900 dark:text-white leading-relaxed">{{ currentQuestion.stem }}</p>
							<div class="space-y-2.5">
								<button
									v-for="opt in currentQuestion.options"
									:key="opt.id"
									type="button"
									class="w-full text-left p-3.5 rounded-xl border transition-all flex items-start gap-3"
									:class="optionButtonClass(opt.id)"
									@click="selectOption(opt.id)"
								>
									<span class="w-7 h-7 rounded-lg font-bold flex items-center justify-center shrink-0 text-xs" :class="optionLetterClass(opt.id)">
										{{ opt.id }}
									</span>
									<span class="leading-relaxed">{{ opt.text }}</span>
								</button>
							</div>
						</div>
					</div>

					<!-- 2. RAPID INTERVAL KRAEPELIN (TES KORAN) -->
					<div
						v-else-if="currentQuestion.questionType === 'KRAEPELIN_COLUMN'"
						class="space-y-5"
					>
						<div class="p-3 rounded-lg bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between text-xs">
							<span>
								Kolom Aktif: <strong>{{ kraepelinColIdx + 1 }} / {{ currentQuestion.kraepelinColumns?.length || 1 }}</strong>
								• Ketik digit satuan penjumlahan (0–9) pada keyboard atau numpad
							</span>
							<UBadge color="indigo" variant="solid" size="xs" class="font-mono">
								Interval Kolom: {{ kraepelinColSecondsLeft }}s
							</UBadge>
						</div>

						<div class="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
							<div class="flex flex-col items-center bg-gray-50 dark:bg-gray-800/50 rounded-xl p-5 border border-gray-200 dark:border-gray-700 space-y-1.5">
								<template v-for="(digit, rIdx) in activeKraepelinDigits" :key="rIdx">
									<div class="text-lg font-mono font-bold text-gray-900 dark:text-white leading-none">
										{{ digit }}
									</div>
									<div
										v-if="rIdx < activeKraepelinDigits.length - 1"
										class="flex items-center gap-2 py-0.5"
									>
										<span class="text-[10px] text-gray-400">+</span>
										<span
											class="w-8 h-7 rounded border flex items-center justify-center font-mono text-sm font-bold"
											:class="
												rIdx === kraepelinRowIdx
													? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 ring-2 ring-emerald-400'
													: 'border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200'
											"
										>
											{{ kraepelinEnteredValue(kraepelinColIdx, rIdx) }}
										</span>
									</div>
								</template>
							</div>

							<!-- Numpad for touch / mouse input -->
							<div class="grid grid-cols-3 gap-2 max-w-[240px] mx-auto">
								<UButton
									v-for="num in [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]"
									:key="num"
									color="gray"
									variant="soft"
									size="lg"
									class="justify-center font-mono text-base font-bold"
									:class="num === 0 ? 'col-span-3' : ''"
									@click="inputKraepelinDigit(num)"
								>
									{{ num }}
								</UButton>
							</div>
						</div>
					</div>

					<!-- 3. INTERACTIVE DRAWING CANVAS (WARTEGG / MENGGAMBAR) -->
					<div v-else-if="currentQuestion.questionType === 'DRAWING_CANVAS'" class="space-y-4">
						<p class="text-sm text-gray-800 dark:text-gray-200 leading-relaxed">{{ currentQuestion.stem }}</p>
						<div class="flex flex-wrap items-center justify-between gap-2">
							<div class="flex items-center gap-2">
								<UButton size="xs" :color="drawTool === 'pen' ? 'emerald' : 'gray'" @click="drawTool = 'pen'">Pensil</UButton>
								<UButton size="xs" :color="drawTool === 'eraser' ? 'amber' : 'gray'" @click="drawTool = 'eraser'">Penghapus</UButton>
								<UButton size="xs" color="red" variant="soft" @click="clearWarteggCanvas">Bersihkan Kanvas</UButton>
							</div>
							<span class="text-[11px] text-gray-500">Gambar otomatis tersimpan setiap goresan</span>
						</div>
						<div class="border border-gray-300 dark:border-gray-700 rounded-xl overflow-hidden bg-white inline-block">
							<canvas
								ref="drawingCanvasRef"
								width="640"
								height="340"
								class="cursor-crosshair max-w-full touch-none"
								@pointerdown="startDraw"
								@pointermove="moveDraw"
								@pointerup="endDraw"
								@pointerleave="endDraw"
							/>
						</div>
					</div>

					<!-- 4. STANDARD MCQ_SINGLE / MCQ_WEIGHTED (incl. TIU Figural Visual SVG) -->
					<div v-else class="space-y-4" :style="{ fontSize: `${fontScale}%` }">
						<p class="text-gray-900 dark:text-white leading-relaxed font-medium whitespace-pre-line">
							{{ currentQuestion.stem }}
						</p>
						<div
							v-if="currentQuestion.stemSvg"
							class="p-4 rounded-xl bg-white border border-gray-200 dark:border-gray-700 overflow-x-auto flex justify-center"
							v-html="currentQuestion.stemSvg"
						/>
						<div :class="currentQuestion.options?.some((o: any) => o.svg) ? 'grid grid-cols-2 sm:grid-cols-5 gap-2.5' : 'space-y-2.5'">
							<button
								v-for="opt in currentQuestion.options"
								:key="opt.id"
								type="button"
								class="w-full text-left p-3.5 rounded-xl border transition-all flex gap-3"
								:class="[
									optionButtonClass(opt.id),
									opt.svg ? 'flex-col items-center justify-center text-center' : 'items-start',
								]"
								@click="selectOption(opt.id)"
							>
								<span class="w-7 h-7 rounded-lg font-bold flex items-center justify-center shrink-0 text-xs" :class="optionLetterClass(opt.id)">
									{{ opt.id }}
								</span>
								<div
									v-if="opt.svg"
									class="p-2 rounded-lg bg-white border border-gray-200 flex items-center justify-center"
									v-html="opt.svg"
								/>
								<span class="leading-relaxed text-xs">{{ opt.text }}</span>
							</button>
						</div>
					</div>

					<!-- Bottom Action Bar -->
					<div class="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-gray-100 dark:border-gray-800">
						<div class="flex items-center gap-2">
							<UButton
								color="gray"
								variant="soft"
								size="sm"
								icon="i-heroicons-arrow-left"
								:disabled="currentIndex === 0 || isKraepelinLocked"
								@click="goToIndex(currentIndex - 1)"
							>
								Sebelumnya
							</UButton>
							<UButton
								color="amber"
								variant="soft"
								size="sm"
								icon="i-heroicons-flag"
								:disabled="isKraepelinLocked"
								@click="toggleDoubtful"
							>
								{{ currentAnswer?.isDoubtful ? 'Hapus Ragu' : 'Ragu-ragu (F)' }}
							</UButton>
							<UButton
								color="gray"
								variant="ghost"
								size="sm"
								:disabled="!currentAnswer?.selectedOptionId || isKraepelinLocked"
								@click="clearOption"
							>
								Hapus Pilihan
							</UButton>
						</div>

						<UButton
							color="emerald"
							size="sm"
							trailing-icon="i-heroicons-arrow-right"
							:disabled="currentIndex >= questions.length - 1 || isKraepelinLocked"
							@click="goToIndex(currentIndex + 1)"
						>
							Simpan &amp; Lanjutkan
						</UButton>
					</div>
				</div>
			</section>

			<!-- Right Sidebar CAT Number Matrix -->
			<aside class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-4 h-fit">
				<h3 class="text-xs font-bold uppercase tracking-wider text-gray-500">
					Navigasi Nomor Soal
				</h3>
				<div class="grid grid-cols-5 gap-2">
					<button
						v-for="(q, idx) in questions"
						:key="q._id"
						type="button"
						:disabled="isKraepelinLocked"
						class="h-9 rounded-lg text-xs font-bold border transition-all"
						:class="matrixCellClass(q, idx)"
						@click="goToIndex(idx)"
					>
						{{ idx + 1 }}
					</button>
				</div>

				<div class="space-y-1.5 pt-3 border-t border-gray-100 dark:border-gray-800 text-[11px] text-gray-500">
					<div class="flex items-center justify-between">
						<span class="flex items-center gap-2"><span class="w-3 h-3 rounded bg-emerald-500 inline-block"></span> Terjawab</span>
						<strong>{{ summaryCounts.answered }}</strong>
					</div>
					<div class="flex items-center justify-between">
						<span class="flex items-center gap-2"><span class="w-3 h-3 rounded bg-amber-400 inline-block"></span> Ragu-ragu</span>
						<strong>{{ summaryCounts.doubtful }}</strong>
					</div>
					<div class="flex items-center justify-between">
						<span class="flex items-center gap-2"><span class="w-3 h-3 rounded bg-gray-200 dark:bg-gray-700 inline-block"></span> Kosong</span>
						<strong>{{ summaryCounts.unanswered }}</strong>
					</div>
				</div>
			</aside>
		</main>

		<!-- Finish Exam Confirmation Modal -->
		<UModal v-model="confirmFinishOpen">
			<UCard>
				<template #header>
					<h3 class="text-base font-bold">Konfirmasi Selesai Ujian</h3>
				</template>
				<div class="space-y-3 text-xs text-gray-600 dark:text-gray-300">
					<p>Apakah Anda yakin ingin mengakhiri sesi ujian dan menghitung skor resmi sekarang?</p>
					<div class="grid grid-cols-3 gap-2 text-center">
						<div class="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30">
							<p class="text-[11px] text-gray-500">Terjawab</p>
							<p class="text-lg font-bold text-emerald-600">{{ summaryCounts.answered }}</p>
						</div>
						<div class="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30">
							<p class="text-[11px] text-gray-500">Ragu-ragu</p>
							<p class="text-lg font-bold text-amber-600">{{ summaryCounts.doubtful }}</p>
						</div>
						<div class="p-2.5 rounded-lg bg-gray-100 dark:bg-gray-800">
							<p class="text-[11px] text-gray-500">Belum Dijawab</p>
							<p class="text-lg font-bold text-gray-700 dark:text-gray-200">{{ summaryCounts.unanswered }}</p>
						</div>
					</div>
				</div>
				<template #footer>
					<div class="flex justify-end gap-2">
						<UButton color="gray" variant="soft" size="xs" @click="confirmFinishOpen = false">Lanjutkan Mengerjakan</UButton>
						<UButton color="red" size="xs" :loading="submitting" @click="submitExam">Kirim &amp; Lihat Skor</UButton>
					</div>
				</template>
			</UCard>
		</UModal>
	</div>
</template>

<script setup lang="ts">
	import { loadCachedAnswers, saveCachedAnswers } from '~/composables/useCbtIndexedDb';

	definePageMeta({ layout: false });

	const route = useRoute();
	const router = useRouter();
	const toast = useToast();
	const sessionId = computed(() => String(route.params.sessionId));

	const sessionMeta = ref<any>(null);
	const questions = ref<any[]>([]);
	const answers = ref<Record<string, any>>({});
	const pendingQueue = ref<Record<string, any>>({});
	const currentIndex = ref(0);
	const fontScale = ref(100);
	const syncStatus = ref<'synced' | 'syncing' | 'offline'>('synced');
	const confirmFinishOpen = ref(false);
	const submitting = ref(false);
	const tabLockedByPeer = ref(false);

	// Server-synchronized countdown
	const remainingSeconds = ref(0);
	let serverOffsetMs = 0;
	let countdownTimer: ReturnType<typeof setInterval> | null = null;
	let syncTimer: ReturnType<typeof setInterval> | null = null;
	let kraepelinTimer: ReturnType<typeof setInterval> | null = null;
	let broadcastChannel: BroadcastChannel | null = null;

	// Kraepelin state
	const kraepelinColIdx = ref(0);
	const kraepelinRowIdx = ref(0);
	const kraepelinColSecondsLeft = ref(20);

	// Drawing Canvas state
	const drawingCanvasRef = ref<HTMLCanvasElement | null>(null);
	const drawTool = ref<'pen' | 'eraser'>('pen');
	let isDrawing = false;

	const currentQuestion = computed(() => questions.value[currentIndex.value] || null);
	const currentAnswer = computed(() =>
		currentQuestion.value ? answers.value[String(currentQuestion.value._id)] : null,
	);
	const isKraepelinLocked = computed(
		() => currentQuestion.value?.questionType === 'KRAEPELIN_COLUMN',
	);

	const activeKraepelinDigits = computed(() => {
		const cols = currentQuestion.value?.kraepelinColumns || [];
		return cols[kraepelinColIdx.value]?.digits || [];
	});

	const summaryCounts = computed(() => {
		let answered = 0;
		let doubtful = 0;
		for (const q of questions.value) {
			const a = answers.value[String(q._id)];
			const hasVal = Boolean(
				a?.selectedOptionId || a?.kraepelinInputs?.length || a?.drawingDataUrl,
			);
			if (hasVal) answered++;
			if (a?.isDoubtful) doubtful++;
		}
		return {
			answered,
			doubtful,
			unanswered: Math.max(0, questions.value.length - answered),
		};
	});

	const formattedRemainingTime = computed(() => {
		const s = Math.max(0, remainingSeconds.value);
		const hrs = Math.floor(s / 3600);
		const mins = Math.floor((s % 3600) / 60);
		const secs = s % 60;
		return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
	});

	const timerBadgeClasses = computed(() => {
		if (remainingSeconds.value <= 180) {
			return 'bg-red-50 dark:bg-red-950/60 text-red-600 border-red-300 animate-pulse';
		}
		if (remainingSeconds.value <= 600) {
			return 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 border-amber-300';
		}
		return 'bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white border-gray-200 dark:border-gray-700';
	});

	const syncStatusLabel = computed(() => {
		if (syncStatus.value === 'syncing') return 'Menyimpan...';
		if (syncStatus.value === 'offline') return 'Tersimpan Lokal (Offline)';
		return 'Tersinkron';
	});

	const syncStatusColor = computed(() => {
		if (syncStatus.value === 'offline') return 'text-amber-500';
		if (syncStatus.value === 'syncing') return 'text-cyan-500';
		return 'text-emerald-600';
	});

	function optionButtonClass(optId: string) {
		const selected = currentAnswer.value?.selectedOptionId === optId;
		return selected
			? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40 text-gray-900 dark:text-white ring-1 ring-emerald-500'
			: 'border-gray-200 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/40 text-gray-800 dark:text-gray-200';
	}

	function optionLetterClass(optId: string) {
		const selected = currentAnswer.value?.selectedOptionId === optId;
		return selected
			? 'bg-emerald-600 text-white'
			: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300';
	}

	function matrixCellClass(q: any, idx: number) {
		const a = answers.value[String(q._id)];
		if (idx === currentIndex.value) return 'bg-blue-600 text-white border-blue-600';
		if (a?.isDoubtful) return 'bg-amber-400 text-gray-900 border-amber-500';
		if (a?.selectedOptionId || a?.kraepelinInputs?.length || a?.drawingDataUrl) {
			return 'bg-emerald-500 text-white border-emerald-600';
		}
		return 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700';
	}

	async function recordLocalAndQueue(qId: string, patch: Record<string, any>) {
		const prev = answers.value[qId] || { revisionId: 0 };
		const next = {
			...prev,
			...patch,
			revisionId: Number(prev.revisionId || 0) + 1,
		};
		answers.value[qId] = next;
		pendingQueue.value[qId] = next;
		await saveCachedAnswers({
			sessionId: sessionId.value,
			answers: answers.value,
			pendingSync: pendingQueue.value,
			updatedAt: Date.now(),
		});
	}

	async function flushPendingSync() {
		const entries = Object.entries(pendingQueue.value);
		if (!entries.length) return;
		syncStatus.value = 'syncing';
		for (const [qId, payload] of entries) {
			try {
				await $fetch(`/api/cbt/sessions/${sessionId.value}/answer`, {
					method: 'POST',
					body: {
						questionId: qId,
						selectedOptionId: payload.selectedOptionId,
						isDoubtful: payload.isDoubtful,
						revisionId: payload.revisionId,
						kraepelinInputs: payload.kraepelinInputs,
						drawingDataUrl: payload.drawingDataUrl,
						currentQuestionIndex: currentIndex.value,
					},
				});
				delete pendingQueue.value[qId];
				syncStatus.value = 'synced';
			} catch {
				syncStatus.value = 'offline';
				break;
			}
		}
		await saveCachedAnswers({
			sessionId: sessionId.value,
			answers: answers.value,
			pendingSync: pendingQueue.value,
			updatedAt: Date.now(),
		});
	}

	function selectOption(optId: string) {
		if (!currentQuestion.value) return;
		recordLocalAndQueue(String(currentQuestion.value._id), { selectedOptionId: optId });
	}

	function clearOption() {
		if (!currentQuestion.value) return;
		recordLocalAndQueue(String(currentQuestion.value._id), { selectedOptionId: undefined });
	}

	function toggleDoubtful() {
		if (!currentQuestion.value) return;
		recordLocalAndQueue(String(currentQuestion.value._id), {
			isDoubtful: !currentAnswer.value?.isDoubtful,
		});
	}

	function goToIndex(idx: number) {
		if (idx < 0 || idx >= questions.value.length) return;
		currentIndex.value = idx;
		flushPendingSync();
		nextTick(() => initWarteggCanvas());
	}

	function kraepelinEnteredValue(colIdx: number, rowIdx: number): string {
		const val = currentAnswer.value?.kraepelinInputs?.[colIdx]?.[rowIdx];
		return val !== undefined && val !== null ? String(val) : '';
	}

	function inputKraepelinDigit(num: number) {
		if (!currentQuestion.value) return;
		const qId = String(currentQuestion.value._id);
		const cols = currentQuestion.value.kraepelinColumns || [];
		const curDigits = cols[kraepelinColIdx.value]?.digits || [];
		const curInputs: number[][] = JSON.parse(
			JSON.stringify(currentAnswer.value?.kraepelinInputs || []),
		);
		if (!curInputs[kraepelinColIdx.value]) curInputs[kraepelinColIdx.value] = [];
		curInputs[kraepelinColIdx.value][kraepelinRowIdx.value] = num;
		recordLocalAndQueue(qId, { kraepelinInputs: curInputs });

		if (kraepelinRowIdx.value < curDigits.length - 2) {
			kraepelinRowIdx.value += 1;
		}
	}

	function initWarteggCanvas() {
		const canvas = drawingCanvasRef.value;
		if (!canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, canvas.width, canvas.height);

		// Draw 4-quadrant Wartegg stimulus seeds
		ctx.strokeStyle = '#cbd5e1';
		ctx.lineWidth = 1.5;
		ctx.strokeRect(10, 10, 300, 155);
		ctx.strokeRect(330, 10, 300, 155);
		ctx.strokeRect(10, 175, 300, 155);
		ctx.strokeRect(330, 175, 300, 155);

		ctx.fillStyle = '#111827';
		ctx.strokeStyle = '#111827';
		ctx.lineWidth = 2.5;
		// Seed 1: Dot
		ctx.beginPath();
		ctx.arc(160, 88, 4, 0, Math.PI * 2);
		ctx.fill();
		// Seed 2: Wave
		ctx.beginPath();
		ctx.moveTo(450, 80);
		ctx.quadraticCurveTo(475, 55, 500, 85);
		ctx.stroke();
		// Seed 3: Three rising vertical bars
		for (let i = 0; i < 3; i++) {
			ctx.beginPath();
			ctx.moveTo(120 + i * 25, 300);
			ctx.lineTo(120 + i * 25, 275 - i * 15);
			ctx.stroke();
		}
		// Seed 4: Small black square
		ctx.fillRect(540, 215, 16, 16);

		if (currentAnswer.value?.drawingDataUrl) {
			const img = new Image();
			img.onload = () => ctx.drawImage(img, 0, 0);
			img.src = currentAnswer.value.drawingDataUrl;
		}
	}

	function startDraw(e: PointerEvent) {
		const canvas = drawingCanvasRef.value;
		if (!canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		const rect = canvas.getBoundingClientRect();
		isDrawing = true;
		ctx.beginPath();
		ctx.moveTo((e.clientX - rect.left) * (canvas.width / rect.width), (e.clientY - rect.top) * (canvas.height / rect.height));
	}

	function moveDraw(e: PointerEvent) {
		if (!isDrawing) return;
		const canvas = drawingCanvasRef.value;
		if (!canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		const rect = canvas.getBoundingClientRect();
		ctx.strokeStyle = drawTool.value === 'eraser' ? '#ffffff' : '#0f172a';
		ctx.lineWidth = drawTool.value === 'eraser' ? 14 : 2.5;
		ctx.lineCap = 'round';
		ctx.lineTo((e.clientX - rect.left) * (canvas.width / rect.width), (e.clientY - rect.top) * (canvas.height / rect.height));
		ctx.stroke();
	}

	function endDraw() {
		if (!isDrawing || !drawingCanvasRef.value || !currentQuestion.value) return;
		isDrawing = false;
		const dataUrl = drawingCanvasRef.value.toDataURL('image/png');
		recordLocalAndQueue(String(currentQuestion.value._id), { drawingDataUrl: dataUrl });
	}

	function clearWarteggCanvas() {
		if (!currentQuestion.value) return;
		recordLocalAndQueue(String(currentQuestion.value._id), { drawingDataUrl: undefined });
		initWarteggCanvas();
	}

	async function submitExam() {
		submitting.value = true;
		try {
			await flushPendingSync();
			await $fetch(`/api/cbt/sessions/${sessionId.value}/submit`, { method: 'POST' });
			await router.replace(`/cbt/result/${sessionId.value}`);
		} catch (err: any) {
			toast.add({ title: 'Gagal mengirim jawaban', description: err?.message, color: 'red' });
		} finally {
			submitting.value = false;
		}
	}

	function enterFullscreen() {
		document.documentElement.requestFullscreen?.().catch(() => {});
	}

	function reloadPage() {
		window.location.reload();
	}

	function onKeyDown(e: KeyboardEvent) {
		if (tabLockedByPeer.value || confirmFinishOpen.value) return;
		if (currentQuestion.value?.questionType === 'KRAEPELIN_COLUMN') {
			if (/^[0-9]$/.test(e.key)) {
				e.preventDefault();
				inputKraepelinDigit(Number(e.key));
			}
			return;
		}
		const keyMap: Record<string, string> = {
			a: 'A', '1': 'A',
			b: 'B', '2': 'B',
			c: 'C', '3': 'C',
			d: 'D', '4': 'D',
			e: 'E', '5': 'E',
		};
		const mapped = keyMap[e.key.toLowerCase()];
		if (mapped && currentQuestion.value?.options?.some((o: any) => o.id === mapped)) {
			selectOption(mapped);
		} else if (e.key === 'ArrowRight' || e.key === 'Enter') {
			goToIndex(currentIndex.value + 1);
		} else if (e.key === 'ArrowLeft') {
			goToIndex(currentIndex.value - 1);
		} else if (e.key.toLowerCase() === 'f') {
			toggleDoubtful();
		} else if (e.key === 'Backspace') {
			clearOption();
		}
	}

	async function onVisibilityChange() {
		if (!document.hidden || tabLockedByPeer.value || submitting.value) return;
		try {
			const res: any = await $fetch(`/api/cbt/sessions/${sessionId.value}/violation`, {
				method: 'POST',
				body: { reason: 'tab_switch_or_blur' },
			});
			const d = res?.data;
			if (sessionMeta.value && d) {
				sessionMeta.value.antiCheatViolations = d.violations;
				if (d.autoSubmitted) {
					toast.add({ title: 'Batas pelanggaran tercapai — Ujian dikumpulkan otomatis.', color: 'red' });
					await router.replace(`/cbt/result/${sessionId.value}`);
				} else {
					toast.add({
						title: `Peringatan Anti-Cheat (${d.violations}/${d.maxViolations})`,
						description: 'Tetap berada di tab ujian. Pelanggaran ke-3 akan menutup ujian otomatis.',
						color: 'amber',
					});
				}
			}
		} catch {
			// ignore
		}
	}

	onMounted(async () => {
		try {
			const res: any = await $fetch(`/api/cbt/sessions/${sessionId.value}/questions`);
			sessionMeta.value = res?.data?.session;
			questions.value = res?.data?.questions || [];
			answers.value = res?.data?.session?.answers || {};
			currentIndex.value = res?.data?.session?.currentQuestionIndex || 0;

			// Merge higher-revision local IndexedDB answers if connection dropped previously
			const cached = await loadCachedAnswers(sessionId.value);
			if (cached?.answers) {
				for (const [qId, cachedAns] of Object.entries(cached.answers)) {
					const srvRev = answers.value[qId]?.revisionId || 0;
					if ((cachedAns?.revisionId || 0) > srvRev) {
						answers.value[qId] = cachedAns;
						pendingQueue.value[qId] = cachedAns;
					}
				}
			}

			// Server-authoritative time sync
			const srvNow = new Date(sessionMeta.value.serverNow).getTime();
			serverOffsetMs = srvNow - Date.now();
			const expiresMs = new Date(sessionMeta.value.serverExpiresAt).getTime();

			const tick = () => {
				const rem = Math.max(0, Math.floor((expiresMs - (Date.now() + serverOffsetMs)) / 1000));
				remainingSeconds.value = rem;
				if (rem <= 0 && !submitting.value) {
					submitExam();
				}
			};
			tick();
			countdownTimer = setInterval(tick, 1000);
			syncTimer = setInterval(flushPendingSync, 3000);

			// Single-Tab Session Lock via BroadcastChannel
			if (typeof BroadcastChannel !== 'undefined') {
				broadcastChannel = new BroadcastChannel(`cbt_lock_${sessionId.value}`);
				broadcastChannel.postMessage({ type: 'CLAIM', tabToken: sessionMeta.value.tabToken });
				broadcastChannel.onmessage = (ev) => {
					if (ev.data?.type === 'CLAIM' && ev.data?.tabToken !== sessionMeta.value?.tabToken) {
						tabLockedByPeer.value = true;
					}
				};
			}

			// Kraepelin Rapid Interval timer
			kraepelinColSecondsLeft.value = sessionMeta.value?.intervalSeconds || 20;
			kraepelinTimer = setInterval(() => {
				if (currentQuestion.value?.questionType !== 'KRAEPELIN_COLUMN') return;
				kraepelinColSecondsLeft.value -= 1;
				if (kraepelinColSecondsLeft.value <= 0) {
					const totalCols = currentQuestion.value.kraepelinColumns?.length || 1;
					if (kraepelinColIdx.value < totalCols - 1) {
						kraepelinColIdx.value += 1;
						kraepelinRowIdx.value = 0;
						kraepelinColSecondsLeft.value = sessionMeta.value?.intervalSeconds || 20;
					}
				}
			}, 1000);

			window.addEventListener('keydown', onKeyDown);
			document.addEventListener('visibilitychange', onVisibilityChange);
			nextTick(() => initWarteggCanvas());
		} catch (err: any) {
			toast.add({
				title: 'Tidak dapat memuat sesi ujian',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
			await router.replace('/cbt');
		}
	});

	onUnmounted(() => {
		if (countdownTimer) clearInterval(countdownTimer);
		if (syncTimer) clearInterval(syncTimer);
		if (kraepelinTimer) clearInterval(kraepelinTimer);
		broadcastChannel?.close();
		window.removeEventListener('keydown', onKeyDown);
		document.removeEventListener('visibilitychange', onVisibilityChange);
	});
</script>
