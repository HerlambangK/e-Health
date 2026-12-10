<template>
	<div class="p-4 sm:p-6 max-w-[1500px] mx-auto space-y-6">
		<!-- Header -->
		<div
			class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-gray-200 dark:border-gray-800"
		>
			<div class="flex items-center gap-3">
				<div
					class="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800/60"
				>
					<UIcon name="i-heroicons-academic-cap" class="w-6 h-6" />
				</div>
				<div>
					<h1
						class="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white"
					>
						CAT / CBT Engine &amp; Pustaka Belajar CPNS
					</h1>
					<p class="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
						Simulasi SKD (TWK, TIU, TKP), TOEFL Section-Locked, Psikotes
						Koran/Wartegg, Pustaka Materi, &amp; Deduplikasi Arsip PDF.
					</p>
				</div>
			</div>
			<div class="flex items-center gap-2">
				<UButton
					icon="i-heroicons-arrow-path"
					color="gray"
					variant="soft"
					size="sm"
					:loading="loadingAll"
					@click="refreshAll"
				>
					Segarkan
				</UButton>
			</div>
		</div>

		<UTabs v-model="activeTab" :items="tabItems">
			<!-- TAB 1: KATALOG TRYOUT & RIWAYAT -->
			<template #tryout>
				<div class="mt-5 space-y-6">
					<!-- Simulasi CAT SKD CPNS 2026 -->
					<div
						class="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-gradient-to-br from-emerald-50 via-white to-cyan-50 dark:from-emerald-950/30 dark:via-gray-900 dark:to-cyan-950/20 p-5 space-y-4"
					>
						<div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
							<div class="space-y-1">
								<p class="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-400">
									KepmenPANRB No. 674 Tahun 2026
								</p>
								<h2 class="text-xl sm:text-2xl font-extrabold text-gray-900 dark:text-white">
									Simulasi CAT SKD CPNS 2026
								</h2>
								<p class="text-xs text-gray-600 dark:text-gray-300 max-w-2xl leading-relaxed">
									110 soal • 100 menit • skor maksimal 550 • passing grade total 311.
									Penilaian mengikuti aturan resmi: TWK/TIU benar +5, TKP skala 1–5,
									tanpa pengurangan nilai.
								</p>
							</div>
							<UButton
								color="emerald"
								size="lg"
								icon="i-heroicons-play"
								:loading="startingPackageId === fullCatPackage?._id"
								:disabled="!fullCatPackage"
								@click="startFullCat"
							>
								{{ fullCatPackage?.activeSession ? 'Lanjutkan CAT 110 Soal' : 'Mulai CAT 110 Soal' }}
							</UButton>
						</div>

						<div class="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
							<div class="rounded-xl border border-white/80 dark:border-gray-800 bg-white/80 dark:bg-gray-900/70 p-3">
								<p class="text-gray-500">Jumlah Soal</p>
								<p class="text-xl font-extrabold font-mono text-gray-900 dark:text-white">110</p>
							</div>
							<div class="rounded-xl border border-white/80 dark:border-gray-800 bg-white/80 dark:bg-gray-900/70 p-3">
								<p class="text-gray-500">Durasi</p>
								<p class="text-xl font-extrabold font-mono text-gray-900 dark:text-white">100 menit</p>
							</div>
							<div class="rounded-xl border border-white/80 dark:border-gray-800 bg-white/80 dark:bg-gray-900/70 p-3">
								<p class="text-gray-500">Skor Maksimal</p>
								<p class="text-xl font-extrabold font-mono text-gray-900 dark:text-white">550</p>
							</div>
							<div class="rounded-xl border border-white/80 dark:border-gray-800 bg-white/80 dark:bg-gray-900/70 p-3">
								<p class="text-gray-500">PG Total</p>
								<p class="text-xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400">311</p>
							</div>
						</div>

						<div class="overflow-x-auto rounded-xl border border-white/80 dark:border-gray-800 bg-white/80 dark:bg-gray-900/70">
							<table class="w-full text-xs text-left">
								<thead class="bg-gray-50/80 dark:bg-gray-800/80 text-gray-500">
									<tr>
										<th class="px-3 py-2">Subtes</th>
										<th class="px-3 py-2">Soal</th>
										<th class="px-3 py-2">Penilaian</th>
										<th class="px-3 py-2">Maks</th>
										<th class="px-3 py-2">Ambang Batas</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-gray-100 dark:divide-gray-800">
									<tr v-for="row in cat2026SubtestRows" :key="row.key">
										<td class="px-3 py-2 font-semibold text-gray-800 dark:text-gray-200">
											{{ row.label }}
											<span class="text-[10px] text-gray-400 font-normal">({{ row.fullName }})</span>
										</td>
										<td class="px-3 py-2 font-mono">{{ row.questionCount }}</td>
										<td class="px-3 py-2 text-gray-500">{{ row.scoring }}</td>
										<td class="px-3 py-2 font-mono">{{ row.maxScore }}</td>
										<td class="px-3 py-2 font-mono font-bold text-emerald-700 dark:text-emerald-400">{{ row.passingGrade }}</td>
									</tr>
									<tr class="bg-emerald-50/60 dark:bg-emerald-950/20">
										<td class="px-3 py-2 font-bold text-gray-900 dark:text-white">Total</td>
										<td class="px-3 py-2 font-mono font-bold">110</td>
										<td class="px-3 py-2 text-gray-500">Tanpa pengurangan nilai</td>
										<td class="px-3 py-2 font-mono font-bold">550</td>
										<td class="px-3 py-2 font-mono font-bold text-emerald-700 dark:text-emerald-400">311</td>
									</tr>
								</tbody>
							</table>
						</div>

						<div class="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] text-gray-600 dark:text-gray-300">
							<p
								v-for="rule in cat2026SpecialRows"
								:key="rule.key"
								class="rounded-lg border border-amber-200/80 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 px-3 py-2"
							>
								<strong>{{ rule.label }}:</strong> {{ rule.description }}
							</p>
						</div>
					</div>

					<div
						class="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3"
					>
						<div>
							<h2 class="text-base font-bold text-gray-900 dark:text-white">
								{{ packages.length }} Paket CBT tersedia
							</h2>
							<p class="text-xs text-gray-500 mt-1">
								{{ filteredPackages.length }} paket ditampilkan ·
								{{ filteredQuestionCount }} soal siap latihan
								<span v-if="archivePackageCount"
									>· {{ archivePackageCount }} paket arsip PDF</span
								>
							</p>
						</div>
						<div class="flex flex-col sm:flex-row gap-2">
							<UInput
								v-model="packageSearch"
								icon="i-heroicons-magnifying-glass"
								placeholder="Cari topik atau hitungan..."
								size="xs"
								class="sm:w-64"
							/>
							<USelect
								v-model="packageSubtest"
								:options="packageSubtestOptions"
								size="xs"
								class="sm:w-44"
							/>
							<UButton
								v-if="isAdmin"
								icon="i-heroicons-document-plus"
								color="emerald"
								size="xs"
								@click="activeTab = 2"
							>
								Impor PDF
							</UButton>
						</div>
					</div>
					<div
						v-if="isAdmin && archivePackageCount === 0"
						class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/20 rounded-lg p-3"
					>
						<p class="text-xs text-amber-900 dark:text-amber-200">
							Katalog ini baru menampilkan paket dasar. Scan arsip PDF, lalu
							tinjau dan publikasikan soal agar paket TWK, TIU, hitungan, dan
							topik lainnya muncul di sini.
						</p>
						<UButton
							color="amber"
							variant="soft"
							size="xs"
							@click="activeTab = 2"
							>Buka CMS PDF</UButton
						>
					</div>
					<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
						<div
							v-for="pkg in filteredPackages"
							:key="pkg._id"
							class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-5 flex flex-col justify-between space-y-4 shadow-sm"
						>
							<div class="space-y-2.5">
								<div class="flex items-center justify-between gap-2">
									<UBadge color="emerald" variant="subtle" size="xs">{{
										pkg.program
									}}</UBadge>
									<UBadge color="indigo" variant="soft" size="xs">{{
										pkg.timerMode
									}}</UBadge>
								</div>
								<h3 class="text-base font-bold text-gray-900 dark:text-white">
									{{ pkg.title }}
								</h3>
								<p
									class="text-xs text-gray-500 dark:text-gray-400 leading-relaxed"
								>
									{{ pkg.description }}
								</p>
							</div>

							<div
								class="space-y-3 pt-2 border-t border-gray-100 dark:border-gray-800"
							>
								<div
									class="flex items-center justify-between text-xs text-gray-600 dark:text-gray-300"
								>
									<span
										>Jumlah Soal: <strong>{{ pkg.questionCount }}</strong></span
									>
									<span
										>Durasi:
										<strong
											>{{ Math.round(pkg.durationSeconds / 60) }} menit</strong
										></span
									>
								</div>
								<div
									v-if="pkg.passingGrades?.TKP"
									class="flex flex-wrap gap-1.5 text-[11px]"
								>
									<span class="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800"
										>PG TWK: {{ pkg.passingGrades.TWK }}</span
									>
									<span class="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800"
										>TIU: {{ pkg.passingGrades.TIU }}</span
									>
									<span class="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800"
										>TKP: {{ pkg.passingGrades.TKP }}</span
									>
								</div>

								<UButton
									block
									:color="pkg.activeSession ? 'amber' : 'emerald'"
									size="sm"
									:loading="startingPackageId === pkg._id"
									@click="startPackage(pkg._id)"
								>
									{{
										pkg.activeSession
											? 'Lanjutkan Sesi Aktif'
											: 'Mulai Simulasi CAT'
									}}
								</UButton>
							</div>
						</div>
					</div>
					<div
						v-if="!filteredPackages.length"
						class="py-10 text-center text-sm text-gray-500"
					>
						Tidak ada paket yang cocok dengan pencarian atau filter ini.
					</div>

					<!-- Riwayat Ujian Peserta -->
					<div
						class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3"
					>
						<h3 class="text-sm font-bold text-gray-900 dark:text-white">
							Riwayat Sesi Ujian &amp; Pembahasan
						</h3>
						<div
							class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800"
						>
							<table class="w-full text-xs text-left">
								<thead class="bg-gray-50 dark:bg-gray-800/80 text-gray-500">
									<tr>
										<th class="px-3 py-2.5">Paket Ujian</th>
										<th class="px-3 py-2.5">Status</th>
										<th class="px-3 py-2.5">TWK / TIU / TKP</th>
										<th class="px-3 py-2.5">Total Skor</th>
										<th class="px-3 py-2.5">Kelulusan PG</th>
										<th class="px-3 py-2.5">Waktu</th>
										<th class="px-3 py-2.5 text-right">Aksi</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-gray-100 dark:divide-gray-800">
									<tr v-if="!historySessions.length">
										<td colspan="7" class="px-4 py-6 text-center text-gray-400">
											Belum ada riwayat simulasi ujian.
										</td>
									</tr>
									<tr
										v-for="s in historySessions"
										:key="s._id"
										class="hover:bg-gray-50/70 dark:hover:bg-gray-800/40"
									>
										<td
											class="px-3 py-2.5 font-semibold text-gray-900 dark:text-white"
										>
											{{ s.packageTitle }}
											<UBadge
												v-if="s.isSmartRetry"
												color="cyan"
												variant="subtle"
												size="xs"
												class="ml-1"
												>Smart Retry</UBadge
											>
										</td>
										<td class="px-3 py-2.5">
											<UBadge
												:color="
													s.status === 'IN_PROGRESS' ? 'amber' : 'emerald'
												"
												variant="soft"
												size="xs"
											>
												{{ s.status }}
											</UBadge>
										</td>
										<td class="px-3 py-2.5 font-mono">
											<span v-if="s.scorecard">
												{{ s.scorecard.twkScore }} /
												{{ s.scorecard.tiuScore }} / {{ s.scorecard.tkpScore }}
											</span>
											<span v-else>-</span>
										</td>
										<td
											class="px-3 py-2.5 font-bold font-mono text-gray-900 dark:text-white"
										>
											{{ s.scorecard?.totalScore ?? '-' }}
										</td>
										<td class="px-3 py-2.5">
											<UBadge
												v-if="s.scorecard"
												:color="
													s.scorecard.passedPassingGrade ? 'emerald' : 'red'
												"
												variant="subtle"
												size="xs"
											>
												{{
													s.scorecard.passedPassingGrade
														? 'LULUS PG'
														: 'BELUM LULUS PG'
												}}
											</UBadge>
										</td>
										<td class="px-3 py-2.5 text-gray-500">
											{{ new Date(s.startedAt).toLocaleString('id-ID') }}
										</td>
										<td class="px-3 py-2.5 text-right">
											<UButton
												v-if="s.status === 'IN_PROGRESS'"
												:to="`/cbt/exam/${s._id}`"
												size="2xs"
												color="amber"
											>
												Lanjutkan
											</UButton>
											<UButton
												v-else
												:to="`/cbt/result/${s._id}`"
												size="2xs"
												color="emerald"
												variant="soft"
											>
												Scorecard &amp; Pembahasan
											</UButton>
										</td>
									</tr>
								</tbody>
							</table>
						</div>
					</div>
				</div>
			</template>

			<!-- TAB 2: PUSTAKA MATERI & REGULASI -->
			<template #materials>
				<div class="mt-5 space-y-4">
					<div
						class="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4"
					>
						<div class="flex flex-wrap items-center gap-2">
							<UInput
								v-model="materialSearch"
								icon="i-heroicons-magnifying-glass"
								placeholder="Cari modul materi / UU / kata baku..."
								size="xs"
								class="w-64"
							/>
							<USelect
								v-model="materialCategory"
								size="xs"
								class="w-40"
								:options="[
									{ label: 'Semua Kategori', value: 'all' },
									{ label: 'TWK', value: 'TWK' },
									{ label: 'TIU', value: 'TIU' },
									{ label: 'TKP', value: 'TKP' },
									{ label: 'Bahasa Inggris', value: 'ENGLISH' },
									{ label: 'Psikotes', value: 'PSIKOTES' },
								]"
							/>
						</div>
						<span class="text-xs text-gray-500">
							Total Modul Terindeks:
							<strong>{{ filteredMaterials.length }}</strong>
						</span>
					</div>

					<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
						<div
							v-for="m in filteredMaterials"
							:key="m._id"
							class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3"
						>
							<div class="flex items-start justify-between gap-2">
								<div>
									<div class="flex items-center gap-1.5 mb-1">
										<UBadge color="emerald" variant="subtle" size="xs">{{
											m.category
										}}</UBadge>
										<UBadge color="gray" variant="soft" size="xs">{{
											m.docType
										}}</UBadge>
									</div>
									<h4 class="text-sm font-bold text-gray-900 dark:text-white">
										{{ m.title }}
									</h4>
									<p class="text-[11px] font-mono text-gray-400">
										{{ m.fileName }} ({{ m.pageCount }} hal)
									</p>
								</div>
								<UButton
									icon="i-heroicons-eye"
									size="2xs"
									color="primary"
									variant="soft"
									@click="previewMaterial(m)"
								>
									Lihat PDF
								</UButton>
							</div>
							<p
								class="text-xs text-gray-600 dark:text-gray-300 leading-relaxed"
							>
								{{ m.contentSummary }}
							</p>
							<ul
								v-if="m.keyPoints?.length"
								class="list-disc list-inside text-[11px] text-gray-500 space-y-1"
							>
								<li v-for="(kp, idx) in m.keyPoints" :key="idx">{{ kp }}</li>
							</ul>
						</div>
					</div>
				</div>
			</template>

			<!-- TAB 3: CMS BANK SOAL & PIPELINE MIGRASI PDF -->
			<template #cms>
				<div class="mt-5 space-y-5">
					<div
						class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
					>
						<div>
							<h3 class="text-sm font-bold text-gray-900 dark:text-white">
								Pipeline Ingesti &amp; Deduplikasi PDF Folder
								<code class="font-mono">Soal CPNS/</code>
							</h3>
							<p class="text-xs text-gray-500 mt-0.5">
								Hitung SHA-256 checksum otomatis untuk menolak duplikat identik,
								pisahkan Pustaka Materi vs Bank Soal, dan ekstraksi soal
								terstruktur ke Staging.
							</p>
						</div>
						<div class="flex items-center gap-2">
							<UButton
								icon="i-heroicons-cpu-chip"
								color="indigo"
								size="sm"
								:loading="ingestingFolder"
								@click="runFolderIngest"
							>
								Scan &amp; Ingest Folder Soal CPNS
							</UButton>
							<UButton
								icon="i-heroicons-plus"
								color="emerald"
								variant="soft"
								size="sm"
								@click="openNewQuestion"
							>
								Tambah Soal Manual
							</UButton>
						</div>
					</div>

					<div
						class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3"
					>
						<div
							class="flex flex-col sm:flex-row sm:items-end justify-between gap-3"
						>
							<div>
								<h4 class="text-sm font-bold text-gray-900 dark:text-white">
									Bank Soal ({{ questionTotal }})
								</h4>
								<p class="text-xs text-gray-500 mt-1">
									Soal terbit beserta kunci dan pembahasan. Pilih Edit untuk
									memperbarui konten.
								</p>
							</div>
							<div class="flex gap-2">
								<UInput
									v-model="questionSearch"
									icon="i-heroicons-magnifying-glass"
									placeholder="Cari soal, topik, PDF..."
									size="xs"
									@keyup.enter="loadQuestionBank(1)"
								/>
								<USelect
									v-model="questionSubtest"
									:options="packageSubtestOptions"
									size="xs"
									class="w-40"
								/>
								<UButton
									icon="i-heroicons-magnifying-glass"
									color="gray"
									variant="soft"
									size="xs"
									:loading="loadingQuestions"
									@click="loadQuestionBank(1)"
									>Cari</UButton
								>
							</div>
						</div>
						<div
							class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800 max-h-[460px]"
						>
							<table class="w-full text-xs text-left">
								<thead
									class="bg-gray-50 dark:bg-gray-800/80 text-gray-500 sticky top-0"
								>
									<tr>
										<th class="px-3 py-2">Subtes / Topik</th>
										<th class="px-3 py-2 min-w-[320px]">Pertanyaan / Sumber</th>
										<th class="px-3 py-2">Pilihan / Kunci</th>
										<th class="px-3 py-2 min-w-[220px]">Pembahasan</th>
										<th class="px-3 py-2 text-right">Aksi</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-gray-100 dark:divide-gray-800">
									<tr v-if="!questionBank.length && !loadingQuestions">
										<td colspan="5" class="px-4 py-8 text-center text-gray-400">
											Belum ada soal yang cocok. Scan PDF dan publikasikan soal
											dari staging.
										</td>
									</tr>
									<tr
										v-for="question in questionBank"
										:key="question._id"
										class="align-top hover:bg-gray-50/70 dark:hover:bg-gray-800/40"
									>
										<td class="px-3 py-2 whitespace-nowrap">
											<UBadge color="emerald" variant="subtle" size="xs">{{
												question.subtest
											}}</UBadge>
											<p class="mt-1 text-gray-500">{{ question.topic }}</p>
										</td>
										<td class="px-3 py-2">
											<p class="line-clamp-3 text-gray-800 dark:text-gray-200">
												{{ question.stem }}
											</p>
											<p class="mt-1 text-[10px] text-gray-400">
												{{
													question.sourceFileName ||
													question.explanationBlocks?.referenceLabel ||
													'Input manual'
												}}
											</p>
										</td>
										<td class="px-3 py-2 whitespace-nowrap">
											{{ question.options?.length || 0 }} opsi · Kunci
											{{ question.correctOptionId || '-' }}
										</td>
										<td class="px-3 py-2 text-gray-600 dark:text-gray-300">
											<p class="line-clamp-3">
												{{
													question.explanationBlocks?.mainExplanation ||
													'Belum ada pembahasan'
												}}
											</p>
										</td>
										<td class="px-3 py-2 text-right">
											<UButton
												icon="i-heroicons-pencil-square"
												color="amber"
												variant="soft"
												size="2xs"
												@click="editQuestion(question)"
												>Edit</UButton
											>
										</td>
									</tr>
								</tbody>
							</table>
						</div>
						<div
							class="flex items-center justify-between text-xs text-gray-500"
						>
							<span
								>Halaman {{ questionPage }} / {{ questionPageCount || 1 }}</span
							>
							<div class="flex gap-2">
								<UButton
									color="gray"
									variant="soft"
									size="2xs"
									:disabled="questionPage <= 1"
									:loading="loadingQuestions"
									@click="loadQuestionBank(questionPage - 1)"
									>Sebelumnya</UButton
								>
								<UButton
									color="gray"
									variant="soft"
									size="2xs"
									:disabled="questionPage >= questionPageCount"
									:loading="loadingQuestions"
									@click="loadQuestionBank(questionPage + 1)"
									>Berikutnya</UButton
								>
							</div>
						</div>
					</div>

					<!-- Staging Table -->
					<div
						class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3"
					>
						<h4
							class="text-xs font-bold uppercase tracking-wider text-gray-500"
						>
							Dokumen Hasil Ingesti &amp; Deteksi Duplikasi ({{
								stagingDocs.length
							}})
						</h4>
						<div
							class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800 max-h-[420px]"
						>
							<table class="w-full text-xs text-left">
								<thead
									class="bg-gray-50 dark:bg-gray-800/80 text-gray-500 sticky top-0"
								>
									<tr>
										<th class="px-3 py-2">Nama Berkas PDF</th>
										<th class="px-3 py-2">Klasifikasi</th>
										<th class="px-3 py-2">Subtes / Topik</th>
										<th class="px-3 py-2">Hash SHA-256</th>
										<th class="px-3 py-2">Soal Diekstrak</th>
										<th class="px-3 py-2">Status Staging</th>
										<th class="px-3 py-2 text-right">Aksi</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-gray-100 dark:divide-gray-800">
									<tr v-if="!stagingDocs.length">
										<td colspan="7" class="px-4 py-6 text-center text-gray-400">
											Klik tombol
											<strong>Scan &amp; Ingest Folder Soal CPNS</strong> untuk
											memproses 90 PDF.
										</td>
									</tr>
									<tr
										v-for="doc in stagingDocs"
										:key="doc._id"
										class="hover:bg-gray-50/70 dark:hover:bg-gray-800/40"
									>
										<td
											class="px-3 py-2 font-medium text-gray-900 dark:text-white"
										>
											{{ doc.fileName }}
											<p
												v-if="doc.pairedWithFileName"
												class="text-[10px] text-cyan-600"
											>
												Dipairing dengan: {{ doc.pairedWithFileName }}
											</p>
										</td>
										<td class="px-3 py-2">
											<UBadge
												:color="
													doc.classification === 'BANK_SOAL'
														? 'emerald'
														: 'gray'
												"
												variant="subtle"
												size="xs"
											>
												{{ doc.classification }}
											</UBadge>
										</td>
										<td class="px-3 py-2">
											{{ doc.subtest }} • {{ doc.topic }}
										</td>
										<td class="px-3 py-2 font-mono text-[10px] text-gray-500">
											{{ doc.fileHash.slice(0, 12) }}...
											<p v-if="doc.isDuplicate" class="text-red-500">
												Duplikat dari {{ doc.duplicateOfFileName }}
											</p>
										</td>
										<td class="px-3 py-2 font-mono">
											{{ doc.extractedCount }} butir
										</td>
										<td class="px-3 py-2">
											<UBadge
												:color="
													doc.stagingStatus === 'PUBLISHED'
														? 'emerald'
														: doc.isDuplicate
															? 'red'
															: 'amber'
												"
												variant="soft"
												size="xs"
											>
												{{ doc.stagingStatus }}
											</UBadge>
										</td>
										<td class="px-3 py-2 text-right">
											<UButton
												v-if="
													!doc.isDuplicate &&
													doc.extractedCount > 0 &&
													doc.stagingStatus !== 'PUBLISHED'
												"
												size="2xs"
												color="amber"
												@click="reviewStagingDoc(doc)"
											>
												Tinjau &amp; Publish
											</UButton>
										</td>
									</tr>
								</tbody>
							</table>
						</div>
					</div>
				</div>
			</template>
		</UTabs>

		<UModal v-model="materialPreviewOpen" :ui="{ width: 'sm:max-w-5xl' }">
			<UCard :ui="{ body: { padding: 'p-0 sm:p-0' } }">
				<template #header>
					<div class="flex items-center justify-between gap-3">
						<div class="min-w-0">
							<h3 class="text-sm font-bold truncate">
								{{ previewMaterialData?.title }}
							</h3>
							<p class="text-xs text-gray-500 truncate">
								{{ previewMaterialData?.fileName }}
							</p>
						</div>
						<div class="flex items-center gap-2 shrink-0">
							<UButton
								tag="a"
								:href="materialPdfUrl(previewMaterialData)"
								target="_blank"
								icon="i-heroicons-arrow-top-right-on-square"
								color="gray"
								variant="soft"
								size="xs"
							>
								Buka tab baru
							</UButton>
							<UButton
								icon="i-heroicons-x-mark"
								color="gray"
								variant="ghost"
								size="xs"
								@click="materialPreviewOpen = false"
							/>
						</div>
					</div>
				</template>
				<iframe
					v-if="previewMaterialData"
					:title="`PDF ${previewMaterialData.title}`"
					:src="materialPdfUrl(previewMaterialData)"
					class="w-full h-[72vh] bg-gray-100"
				/>
			</UCard>
		</UModal>

		<UModal v-model="stagingReviewOpen" :ui="{ width: 'sm:max-w-4xl' }">
			<UCard>
				<template #header>
					<div class="flex items-center justify-between gap-3">
						<div>
							<h3 class="text-sm font-bold">Tinjau hasil ekstraksi soal</h3>
							<p class="text-xs text-gray-500">
								{{ reviewDocument?.fileName }} · {{ reviewDrafts.length }} soal
							</p>
						</div>
						<UButton
							icon="i-heroicons-x-mark"
							color="gray"
							variant="ghost"
							size="xs"
							@click="stagingReviewOpen = false"
						/>
					</div>
				</template>
				<div class="max-h-[65vh] overflow-y-auto space-y-4 pr-1">
					<section
						v-for="(draft, index) in reviewDrafts"
						:key="draft.questionNumber || index"
						class="border border-gray-200 dark:border-gray-700 rounded-lg p-3 space-y-2.5"
					>
						<div class="flex items-center justify-between gap-3">
							<span class="text-xs font-bold"
								>Soal {{ draft.questionNumber || index + 1 }}</span
							>
							<USelect
								v-model="draft.correctOptionId"
								:options="getDraftOptionIds(draft)"
								size="xs"
								class="w-24"
							/>
						</div>
						<UTextarea
							v-model="draft.stem"
							placeholder="Pertanyaan"
							:rows="2"
							size="xs"
						/>
						<div
							v-for="option in draft.options"
							:key="option.id"
							class="grid grid-cols-[2rem_1fr] items-center gap-2"
						>
							<span class="text-xs font-bold text-gray-500">{{
								option.id
							}}</span>
							<UInput
								v-model="option.text"
								:placeholder="`Opsi ${option.id}`"
								size="xs"
							/>
						</div>
						<UTextarea
							v-model="draft.mainExplanation"
							placeholder="Pembahasan / alasan kunci jawaban"
							:rows="2"
							size="xs"
						/>
					</section>
				</div>
				<template #footer>
					<div class="flex justify-between items-center gap-3">
						<p class="text-xs text-gray-500">
							Pastikan setiap soal memiliki kunci jawaban yang benar sebelum
							masuk paket CBT.
						</p>
						<div class="flex gap-2 shrink-0">
							<UButton
								color="gray"
								variant="soft"
								size="xs"
								@click="stagingReviewOpen = false"
								>Batal</UButton
							>
							<UButton
								color="emerald"
								size="xs"
								:loading="publishingDocId === reviewDocument?._id"
								@click="publishStagingDoc"
								>Publish ke CBT</UButton
							>
						</div>
					</div>
				</template>
			</UCard>
		</UModal>

		<!-- MODAL ADD MANUAL QUESTION -->
		<UModal v-model="questionModalOpen" :ui="{ width: 'sm:max-w-xl' }">
			<UCard>
				<template #header>
					<h3 class="text-base font-bold">
						{{
							editingQuestionId
								? 'Edit Soal Bank Soal'
								: 'Tambah Soal Polimorfik ke Bank Soal'
						}}
					</h3>
				</template>
				<div class="space-y-3 text-xs">
					<div class="grid grid-cols-2 gap-2">
						<USelect
							v-model="newQuestion.subtest"
							:options="['TWK', 'TIU', 'TKP', 'ENGLISH', 'PSIKOTES']"
							size="xs"
						/>
						<UInput
							v-model="newQuestion.topic"
							placeholder="Topik (mis: Tata Negara)"
							size="xs"
						/>
					</div>
					<UTextarea
						v-model="newQuestion.stem"
						placeholder="Teks pertanyaan..."
						:rows="3"
						size="xs"
					/>
					<div class="grid grid-cols-1 gap-1.5">
						<UInput
							v-for="opt in ['A', 'B', 'C', 'D', 'E']"
							:key="opt"
							v-model="newQuestion.optionTexts[opt]"
							:placeholder="`Opsi ${opt}`"
							size="xs"
						/>
					</div>
					<div class="grid grid-cols-2 gap-2">
						<USelect
							v-model="newQuestion.correctOptionId"
							:options="['A', 'B', 'C', 'D', 'E']"
							size="xs"
						/>
						<UInput
							v-model="newQuestion.quickTrick"
							placeholder="Trik cepat / kata kunci..."
							size="xs"
						/>
					</div>
					<UTextarea
						v-model="newQuestion.mainExplanation"
						placeholder="Pembahasan lengkap..."
						:rows="2"
						size="xs"
					/>
					<UTextarea
						v-model="newQuestion.distractorNote"
						placeholder="Analisis opsi pengecoh (opsional)"
						:rows="2"
						size="xs"
					/>
					<UInput
						v-model="newQuestion.referenceLabel"
						placeholder="Sumber referensi / PDF"
						size="xs"
					/>
				</div>
				<template #footer>
					<div class="flex justify-end gap-2">
						<UButton
							color="gray"
							variant="ghost"
							size="xs"
							@click="closeQuestionModal"
							>Batal</UButton
						>
						<UButton
							color="emerald"
							size="xs"
							:loading="savingQuestion"
							@click="saveQuestion"
							>{{
								editingQuestionId ? 'Simpan Perubahan' : 'Simpan Soal'
							}}</UButton
						>
					</div>
				</template>
			</UCard>
		</UModal>
	</div>
</template>

<script setup lang="ts">
	import { normalizeRole } from '~/utils/permissions';
	import {
		CAT_2026_SPECIAL_JALUR,
		CAT_2026_SUBTESTS,
	} from '~/utils/cat-cpns-2026';

	useHead({ title: 'CBT & CAT CPNS - e-Health' });

	const toast = useToast();
	const router = useRouter();
	const { data: session } = useAuth();
	const isAdmin = computed(
		() => normalizeRole((session.value?.user as any)?.role) === 'admin',
	);

	const activeTab = ref(0);
	const tabItems = computed(() => {
		const base = [
			{
				label: 'Katalog Tryout & Riwayat',
				slot: 'tryout',
				icon: 'i-heroicons-clipboard-document-check',
			},
			{
				label: 'Pustaka Materi & Regulasi',
				slot: 'materials',
				icon: 'i-heroicons-book-open',
			},
		];
		if (isAdmin.value) {
			base.push({
				label: 'CMS & Pipeline Soal CPNS',
				slot: 'cms',
				icon: 'i-heroicons-wrench-screwdriver',
			});
		}
		return base;
	});

	const loadingAll = ref(false);
	const packages = ref<any[]>([]);
	const cat2026SubtestRows = Object.values(CAT_2026_SUBTESTS);
	const cat2026SpecialRows = CAT_2026_SPECIAL_JALUR;
	const fullCatPackage = computed(
		() =>
			packages.value.find((pkg) => pkg.code === 'CPNS-HOTS-2026-FULL') ||
			packages.value.find((pkg) => Number(pkg.questionCount) >= 110) ||
			null,
	);
	const historySessions = ref<any[]>([]);
	const materials = ref<any[]>([]);
	const stagingDocs = ref<any[]>([]);
	const questionBank = ref<any[]>([]);
	const questionTotal = ref(0);
	const questionPage = ref(1);
	const questionPageCount = ref(1);
	const questionSearch = ref('');
	const questionSubtest = ref('all');
	const loadingQuestions = ref(false);
	const materialPreviewOpen = ref(false);
	const previewMaterialData = ref<any>(null);
	const stagingReviewOpen = ref(false);
	const reviewDocument = ref<any>(null);
	const reviewDrafts = ref<any[]>([]);
	const startingPackageId = ref<string | null>(null);
	const ingestingFolder = ref(false);
	const publishingDocId = ref<string | null>(null);

	const materialSearch = ref('');
	const materialCategory = ref('all');
	const packageSearch = ref('');
	const packageSubtest = ref('all');
	const packageSubtestOptions = [
		{ label: 'Semua subtes', value: 'all' },
		{ label: 'TWK', value: 'TWK' },
		{ label: 'TIU / Hitungan', value: 'TIU' },
		{ label: 'TKP', value: 'TKP' },
		{ label: 'Bahasa Inggris', value: 'ENGLISH' },
		{ label: 'Psikotes', value: 'PSIKOTES' },
		{ label: 'Bidang', value: 'BIDANG' },
	];
	const archivePackageCount = computed(
		() =>
			packages.value.filter((pkg) => String(pkg.code).startsWith('ARC-'))
				.length,
	);
	const filteredPackages = computed(() => {
		const query = packageSearch.value.trim().toLowerCase();
		return packages.value.filter((pkg) => {
			const subtests = (pkg.sections || []).map(
				(section: any) => section.subtest,
			);
			if (
				packageSubtest.value !== 'all' &&
				!subtests.includes(packageSubtest.value)
			)
				return false;
			if (!query) return true;
			return `${pkg.title} ${pkg.program} ${pkg.description} ${subtests.join(' ')}`
				.toLowerCase()
				.includes(query);
		});
	});
	const filteredQuestionCount = computed(() =>
		filteredPackages.value.reduce(
			(sum, pkg) => sum + Number(pkg.questionCount || 0),
			0,
		),
	);

	const questionModalOpen = ref(false);
	const savingQuestion = ref(false);
	const editingQuestionId = ref<string | null>(null);
	const newQuestion = reactive({
		subtest: 'TWK',
		topic: 'Tata Negara',
		stem: '',
		optionTexts: { A: '', B: '', C: '', D: '', E: '' } as Record<
			string,
			string
		>,
		correctOptionId: 'A',
		quickTrick: '',
		mainExplanation: '',
		distractorNote: '',
		referenceLabel: '',
	});

	const filteredMaterials = computed(() => {
		return materials.value.filter((m) => {
			if (
				materialCategory.value !== 'all' &&
				m.category !== materialCategory.value
			)
				return false;
			if (materialSearch.value.trim()) {
				const q = materialSearch.value.toLowerCase();
				return `${m.title} ${m.topic} ${m.fileName}`.toLowerCase().includes(q);
			}
			return true;
		});
	});

	async function refreshAll() {
		loadingAll.value = true;
		try {
			const calls: Promise<any>[] = [
				$fetch('/api/cbt/packages'),
				$fetch('/api/cbt/sessions/history'),
				$fetch('/api/cbt/materials'),
			];
			if (isAdmin.value) {
				calls.push($fetch('/api/cbt/cms/staging'));
				calls.push(
					$fetch('/api/cbt/cms/questions', {
						query: {
							page: questionPage.value,
							limit: 50,
							search: questionSearch.value,
							subtest: questionSubtest.value,
						},
					}),
				);
			}
			const [pkgRes, histRes, matRes, stgRes, questionRes]: any =
				await Promise.all(calls);
			packages.value = pkgRes?.data?.packages || [];
			historySessions.value = histRes?.data?.sessions || [];
			materials.value = matRes?.data?.materials || [];
			if (stgRes?.data?.documents) stagingDocs.value = stgRes.data.documents;
			if (questionRes?.data?.questions) {
				questionBank.value = questionRes.data.questions;
				questionTotal.value = questionRes.data.pagination?.total || 0;
				questionPage.value = questionRes.data.pagination?.page || 1;
				questionPageCount.value = questionRes.data.pagination?.pageCount || 1;
			}
		} catch (err: any) {
			toast.add({
				title: 'Gagal memuat CBT',
				description: err?.message,
				color: 'red',
			});
		} finally {
			loadingAll.value = false;
		}
	}

	async function startFullCat() {
		if (!fullCatPackage.value?._id) {
			await refreshAll();
			return;
		}
		await startPackage(fullCatPackage.value._id);
	}

	async function startPackage(packageId: string) {
		startingPackageId.value = packageId;
		try {
			const res: any = await $fetch('/api/cbt/sessions/start', {
				method: 'POST',
				body: { packageId },
			});
			const sId = res?.data?._id;
			if (sId) {
				await router.push(`/cbt/exam/${sId}`);
			}
		} catch (err: any) {
			toast.add({
				title: 'Gagal memulai ujian',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			startingPackageId.value = null;
		}
	}

	async function runFolderIngest() {
		ingestingFolder.value = true;
		try {
			const res: any = await $fetch('/api/cbt/cms/ingest-folder', {
				method: 'POST',
			});
			const d = res?.data;
			toast.add({
				title: 'Ingesti Soal CPNS Selesai',
				description: `${d.totalFiles} berkas (${d.uniqueFiles} unik, ${d.duplicatesSkipped} duplikat dilewati, ${d.materialsUpserted} materi, ${d.totalDraftQuestionsExtracted} draft soal)`,
				color: 'emerald',
			});
			await refreshAll();
		} catch (err: any) {
			toast.add({
				title: 'Ingesti gagal',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			ingestingFolder.value = false;
		}
	}

	function materialPdfUrl(material: any) {
		return material?._id
			? `/api/cbt/materials/${material._id}/file#view=FitH`
			: '';
	}

	function previewMaterial(material: any) {
		previewMaterialData.value = material;
		materialPreviewOpen.value = true;
	}

	function reviewStagingDoc(doc: any) {
		reviewDocument.value = doc;
		reviewDrafts.value = JSON.parse(JSON.stringify(doc.sampleDrafts || []));
		stagingReviewOpen.value = true;
	}

	function getDraftOptionIds(draft: any) {
		return (draft.options || []).map((option: any) => option.id);
	}

	async function loadQuestionBank(page = 1) {
		loadingQuestions.value = true;
		try {
			const res: any = await $fetch('/api/cbt/cms/questions', {
				query: {
					page,
					limit: 50,
					search: questionSearch.value,
					subtest: questionSubtest.value,
				},
			});
			questionBank.value = res?.data?.questions || [];
			questionTotal.value = res?.data?.pagination?.total || 0;
			questionPage.value = res?.data?.pagination?.page || 1;
			questionPageCount.value = res?.data?.pagination?.pageCount || 1;
		} catch (err: any) {
			toast.add({
				title: 'Gagal memuat Bank Soal',
				description: err?.message,
				color: 'red',
			});
		} finally {
			loadingQuestions.value = false;
		}
	}

	function editQuestion(question: any) {
		editingQuestionId.value = String(question._id);
		newQuestion.subtest = question.subtest || 'TWK';
		newQuestion.topic = question.topic || 'Umum';
		newQuestion.stem = question.stem || '';
		newQuestion.correctOptionId = question.correctOptionId || 'A';
		newQuestion.mainExplanation =
			question.explanationBlocks?.mainExplanation || '';
		newQuestion.quickTrick = question.explanationBlocks?.quickTrick || '';
		newQuestion.distractorNote =
			question.explanationBlocks?.distractorNote || '';
		newQuestion.referenceLabel =
			question.explanationBlocks?.referenceLabel || '';
		for (const optionId of ['A', 'B', 'C', 'D', 'E']) {
			newQuestion.optionTexts[optionId] =
				question.options?.find((option: any) => option.id === optionId)?.text ||
				'';
		}
		questionModalOpen.value = true;
	}

	function resetQuestionForm() {
		editingQuestionId.value = null;
		newQuestion.subtest = 'TWK';
		newQuestion.topic = 'Umum';
		newQuestion.stem = '';
		newQuestion.correctOptionId = 'A';
		newQuestion.mainExplanation = '';
		newQuestion.distractorNote = '';
		newQuestion.quickTrick = '';
		newQuestion.referenceLabel = '';
		for (const optionId of ['A', 'B', 'C', 'D', 'E']) {
			newQuestion.optionTexts[optionId] = '';
		}
	}

	function openNewQuestion() {
		resetQuestionForm();
		questionModalOpen.value = true;
	}

	function closeQuestionModal() {
		questionModalOpen.value = false;
		resetQuestionForm();
	}

	async function publishStagingDoc() {
		const docId = reviewDocument.value?._id;
		if (!docId) return;
		publishingDocId.value = docId;
		try {
			const res: any = await $fetch(`/api/cbt/cms/staging/${docId}/publish`, {
				method: 'POST',
				body: { sampleDrafts: reviewDrafts.value },
			});
			toast.add({
				title: 'Soal Dipublikasikan',
				description: `${res?.data?.publishedCount || 0} soal masuk ke ${res?.data?.packageTitle || 'Bank Soal'}.`,
				color: 'emerald',
			});
			stagingReviewOpen.value = false;
			await refreshAll();
		} catch (err: any) {
			toast.add({
				title: 'Gagal publish',
				description: err?.message,
				color: 'red',
			});
		} finally {
			publishingDocId.value = null;
		}
	}

	async function saveQuestion() {
		savingQuestion.value = true;
		try {
			const options = ['A', 'B', 'C', 'D', 'E']
				.filter((k) => newQuestion.optionTexts[k]?.trim())
				.map((k) => ({ id: k, text: newQuestion.optionTexts[k].trim() }));
			const body = {
				subtest: newQuestion.subtest,
				topic: newQuestion.topic,
				stem: newQuestion.stem,
				options,
				correctOptionId: newQuestion.correctOptionId,
				explanationBlocks: {
					mainExplanation: newQuestion.mainExplanation,
					quickTrick: newQuestion.quickTrick,
					distractorNote: newQuestion.distractorNote,
					referenceLabel: newQuestion.referenceLabel,
				},
			};
			if (editingQuestionId.value) {
				await $fetch(`/api/cbt/cms/questions/${editingQuestionId.value}`, {
					method: 'PUT',
					body,
				});
				toast.add({
					title: 'Soal dan pembahasan diperbarui',
					color: 'emerald',
				});
			} else {
				const skdPkg = packages.value.find((p) => p.code === 'SKD-CAT-CORE-01');
				await $fetch('/api/cbt/cms/questions', {
					method: 'POST',
					body: { ...body, packageId: skdPkg?._id },
				});
				toast.add({ title: 'Soal berhasil disimpan', color: 'emerald' });
			}
			closeQuestionModal();
			newQuestion.stem = '';
			await refreshAll();
		} catch (err: any) {
			toast.add({
				title: 'Gagal menyimpan soal',
				description: err?.message,
				color: 'red',
			});
		} finally {
			savingQuestion.value = false;
		}
	}

	onMounted(() => {
		refreshAll();
	});
</script>
