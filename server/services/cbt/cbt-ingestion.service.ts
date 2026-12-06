import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import CbtMaterial from '~/server/models/CbtMaterial';
import CbtPackage from '~/server/models/CbtPackage';
import CbtQuestion from '~/server/models/CbtQuestion';
import CbtStagingDocument from '~/server/models/CbtStagingDocument';
import {
	classifyArchiveFilename,
	extractStructuredMcqFromText,
	extractLowercaseMcqFromText,
	SKD_PASSING_GRADES,
} from '~/server/utils/cbt-engine';

const DEFAULT_ARCHIVE_DIR = path.resolve(process.cwd(), 'Soal CPNS');

async function renderPdfPageText(pageData: any): Promise<string> {
	const { items } = await pageData.getTextContent({
		normalizeWhitespace: true,
		disableCombineTextItems: true,
	});
	const rows: Array<{ y: number; items: any[] }> = [];

	for (const item of items) {
		if (!item.str.trim()) continue;
		const y = Number(item.transform?.[5] || 0);
		if (y < 50 && /^\d{1,3}$/.test(item.str.trim())) continue;
		let row = rows.find((candidate) => Math.abs(candidate.y - y) < 1.5);
		if (!row) {
			row = { y, items: [] };
			rows.push(row);
		}
		row.items.push(item);
	}

	return rows
		.sort((a, b) => b.y - a.y)
		.map((row) => {
			const lineItems = row.items.sort(
				(a, b) => Number(a.transform?.[4] || 0) - Number(b.transform?.[4] || 0),
			);
			let line = '';
			let previousRight = -Infinity;
			let previousItem: any;

			for (const item of lineItems) {
				const x = Number(item.transform?.[4] || 0);
				if (
					previousItem &&
					item.str === previousItem.str &&
					Math.abs(x - Number(previousItem.transform?.[4] || 0)) < 0.1
				) {
					continue;
				}
				if (line && x - previousRight > 1.5) line += ' ';
				line += item.str;
				previousRight = x + Number(item.width || 0);
				previousItem = item;
			}
			return line;
		})
		.join('\n');
}

function isValidDraft(
	draft: ReturnType<typeof extractStructuredMcqFromText>[number],
) {
	const optionIds = draft.options.map((option) => option.id);
	return (
		draft.options.length >= 4 &&
		draft.options.length <= 5 &&
		new Set(optionIds).size === optionIds.length &&
		(!draft.correctOptionId || optionIds.includes(draft.correctOptionId))
	);
}

function getBestDraftCandidate(text: string) {
	const structured = extractStructuredMcqFromText(text, 500);
	const lowercase = extractLowercaseMcqFromText(text, 500);
	const quality = (drafts: typeof structured) => {
		const validDrafts = drafts.filter(isValidDraft);
		return (
			validDrafts.length +
			validDrafts.filter((draft) => draft.correctOptionId).length * 2 +
			validDrafts.filter((draft) => draft.mainExplanation).length
		);
	};
	return quality(structured) >= quality(lowercase) ? structured : lowercase;
}

function extractDraftQuestions(text: string) {
	return getBestDraftCandidate(text).filter(isValidDraft);
}

function needsLayoutFallback(text: string) {
	const candidate = getBestDraftCandidate(text);
	const validCount = candidate.filter(isValidDraft).length;
	return !candidate.length || validCount / candidate.length < 0.6;
}

async function extractPdfTextSafe(
	buffer: Buffer,
	allowLayoutFallback = false,
): Promise<{ pageCount: number; text: string }> {
	try {
		const require = createRequire(import.meta.url);
		const pdfParse = require('pdf-parse') as (
			data: Buffer,
			options?: { pagerender: (pageData: any) => Promise<string> },
		) => Promise<{ numpages?: number; text?: string }>;
		const parsed = await pdfParse(buffer);
		let text = String(parsed?.text || '');
		let pageCount = Number(parsed?.numpages || 1);
		if (allowLayoutFallback && needsLayoutFallback(text)) {
			const layoutParsed = await pdfParse(buffer, {
				pagerender: renderPdfPageText,
			});
			const layoutText = String(layoutParsed?.text || '');
			if (!needsLayoutFallback(layoutText)) {
				text = layoutText;
				pageCount = Number(layoutParsed?.numpages || pageCount);
			}
		}
		return {
			pageCount,
			text,
		};
	} catch {
		return { pageCount: 1, text: '' };
	}
}

function summarizeTextExcerpt(text: string): {
	summary: string;
	keyPoints: string[];
} {
	const cleaned = text
		.replace(/\u00a0/g, ' ')
		.replace(/CPNSONLINE\s+INDONESIA[\s\S]*?WWW\.CPNSONLINE\.COM\s*\d*/gi, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	const summary =
		cleaned.slice(0, 600) ||
		'Dokumen materi/referensi resmi dari arsip Soal CPNS.';
	const sentences = cleaned
		.split(/(?<=[.!?])\s+/)
		.filter((s) => s.length > 30 && s.length < 220)
		.slice(0, 5);
	return { summary, keyPoints: sentences };
}

export interface FolderIngestSummary {
	totalFiles: number;
	uniqueFiles: number;
	duplicatesSkipped: number;
	materialsUpserted: number;
	stagingDocumentsUpserted: number;
	totalDraftQuestionsExtracted: number;
	pairedFilesCount: number;
}

/**
 * Scans the local `Soal CPNS` archive directory, performs SHA-256 deduplication,
 * separates Pustaka Materi from Bank Soal, pairs split question/explanation PDFs,
 * and populates staging drafts for admin review/publish.
 */
export async function ingestSoalCpnsFolder(
	folderPath = DEFAULT_ARCHIVE_DIR,
): Promise<FolderIngestSummary> {
	const entries = await fs.readdir(folderPath, { withFileTypes: true });
	const pdfFiles = entries
		.filter(
			(e) => e.isFile() && /\.pdf$/i.test(e.name) && !e.name.startsWith('.'),
		)
		.map((e) => e.name)
		.sort();

	const seenHashes = new Map<string, string>();
	const parsedDocs: Array<{
		fileName: string;
		size: number;
		hash: string;
		classification: ReturnType<typeof classifyArchiveFilename>;
		isDuplicate: boolean;
		duplicateOf?: string;
		pageCount: number;
		text: string;
	}> = [];

	for (const fileName of pdfFiles) {
		const fullPath = path.join(folderPath, fileName);
		const buf = await fs.readFile(fullPath);
		const hash = crypto
			.createHash('sha256')
			.update(new Uint8Array(buf))
			.digest('hex');

		const existingOwner = seenHashes.get(hash);
		const isDuplicate = Boolean(existingOwner);
		if (!existingOwner) {
			seenHashes.set(hash, fileName);
		}

		const classification = classifyArchiveFilename(fileName);
		let pageCount = 1;
		let text = '';
		if (!isDuplicate) {
			const extracted = await extractPdfTextSafe(
				buf,
				['BANK_SOAL', 'PEMBAHASAN'].includes(classification.classification),
			);
			pageCount = extracted.pageCount;
			text = extracted.text;
		}

		parsedDocs.push({
			fileName,
			size: buf.length,
			hash,
			classification,
			isDuplicate,
			duplicateOf: existingOwner,
			pageCount,
			text,
		});
	}

	// Build map of PEMBAHASAN documents by pairKey for automatic pairing
	const pembahasanByKey = new Map<string, string>();
	for (const d of parsedDocs) {
		if (
			!d.isDuplicate &&
			d.classification.classification === 'PEMBAHASAN' &&
			d.classification.pairKey
		) {
			pembahasanByKey.set(d.classification.pairKey, d.fileName);
		}
	}

	let materialsUpserted = 0;
	let stagingDocumentsUpserted = 0;
	let totalDraftQuestionsExtracted = 0;
	let pairedFilesCount = 0;
	let duplicatesSkipped = 0;

	for (const d of parsedDocs) {
		if (d.isDuplicate) duplicatesSkipped++;

		const isMaterialDoc =
			!d.isDuplicate &&
			(d.classification.classification === 'PUSTAKA_MATERI' ||
				d.classification.classification === 'REGULASI');

		if (isMaterialDoc) {
			const { summary, keyPoints } = summarizeTextExcerpt(d.text);
			await CbtMaterial.findOneAndUpdate(
				{ fileHash: d.hash },
				{
					$set: {
						title: d.fileName.replace(/\.pdf$/i, ''),
						category: d.classification.subtest,
						topic: d.classification.topic,
						docType:
							d.classification.classification === 'REGULASI'
								? 'REGULATION'
								: /kata\s*baku/i.test(d.fileName)
									? 'VOCABULARY'
									: 'MATERIAL',
						fileHash: d.hash,
						fileName: d.fileName,
						fileSizeBytes: d.size,
						pageCount: d.pageCount,
						contentSummary: summary,
						keyPoints,
						extractedExcerpt: d.text.slice(0, 6000),
						isPublished: true,
					},
				},
				{ upsert: true },
			);
			materialsUpserted++;
		}

		const sampleDrafts =
			!d.isDuplicate &&
			(d.classification.classification === 'BANK_SOAL' ||
				d.classification.classification === 'PEMBAHASAN')
				? extractDraftQuestions(d.text)
				: [];

		totalDraftQuestionsExtracted += sampleDrafts.length;

		const pairedWithFileName =
			!d.isDuplicate &&
			d.classification.classification === 'BANK_SOAL' &&
			d.classification.pairKey
				? pembahasanByKey.get(d.classification.pairKey)
				: undefined;
		if (pairedWithFileName) pairedFilesCount++;

		await CbtStagingDocument.findOneAndUpdate(
			{ fileName: d.fileName },
			{
				$set: {
					fileName: d.fileName,
					fileSizeBytes: d.size,
					fileHash: d.hash,
					classification: d.classification.classification,
					subtest: d.classification.subtest,
					topic: d.classification.topic,
					pairKey: d.classification.pairKey,
					pairedWithFileName,
					isDuplicate: d.isDuplicate,
					duplicateOfFileName: d.duplicateOf,
					stagingStatus: d.isDuplicate ? 'DUPLICATE_SKIPPED' : 'DRAFT_STAGING',
					pageCount: d.pageCount,
					extractedCount: sampleDrafts.length,
					sampleDrafts,
				},
			},
			{ upsert: true },
		);
		stagingDocumentsUpserted++;
	}

	return {
		totalFiles: pdfFiles.length,
		uniqueFiles: seenHashes.size,
		duplicatesSkipped,
		materialsUpserted,
		stagingDocumentsUpserted,
		totalDraftQuestionsExtracted,
		pairedFilesCount,
	};
}

export async function syncCbtArchivePackages() {
	const questions = await CbtQuestion.find({
		status: 'PUBLISHED',
		sourceFileName: { $exists: true, $ne: '' },
		correctOptionId: { $exists: true, $ne: '' },
		'explanationBlocks.mainExplanation': { $exists: true, $ne: '' },
	})
		.select(
			'_id subtest topic questionType options correctOptionId sourceFileName explanationBlocks',
		)
		.sort({ subtest: 1, topic: 1, sourceFileName: 1, questionNumber: 1 })
		.lean();

	const groups = new Map<
		string,
		{
			subtest: string;
			topic: string;
			questionIds: any[];
			sourceFiles: Set<string>;
		}
	>();

	for (const question of questions) {
		const optionIds = (question.options || []).map((option) => option.id);
		if (
			!question.sourceFileName ||
			!['MCQ_SINGLE', 'MCQ_WEIGHTED'].includes(question.questionType) ||
			optionIds.length < 4 ||
			optionIds.length > 5 ||
			new Set(optionIds).size !== optionIds.length ||
			!optionIds.includes(String(question.correctOptionId)) ||
			!question.explanationBlocks?.mainExplanation?.trim()
		) {
			continue;
		}

		const topic = question.topic || 'Umum';
		const groupKey = `${question.subtest}::${topic}`;
		const group = groups.get(groupKey) || {
			subtest: question.subtest,
			topic,
			questionIds: [],
			sourceFiles: new Set<string>(),
		};
		group.questionIds.push(question._id);
		group.sourceFiles.add(question.sourceFileName);
		groups.set(groupKey, group);
	}

	const packages = [];
	const activePackageCodes: string[] = [];
	for (const [groupKey, group] of groups) {
		const code = `ARC-${crypto
			.createHash('sha1')
			.update(groupKey)
			.digest('hex')
			.slice(0, 16)
			.toUpperCase()}`;
		activePackageCodes.push(code);
		const questionCount = group.questionIds.length;
		const pkg = await CbtPackage.findOneAndUpdate(
			{ code },
			{
				$set: {
					title: `Latihan ${group.subtest} - ${group.topic}`,
					program: `Latihan ${group.subtest}`,
					description: `${questionCount} soal dari ${group.sourceFiles.size} berkas PDF. Kunci dan pembahasan tersedia setelah simulasi.`,
					timerMode: 'GLOBAL_POOL',
					durationSeconds: Math.min(6000, Math.max(600, questionCount * 90)),
					sections: [{ name: group.topic, subtest: group.subtest }],
					passingGrades: {},
					questionIds: group.questionIds,
					antiCheatMaxViolations: 3,
					isPublished: true,
				},
			},
			{ upsert: true, new: true, setDefaultsOnInsert: true },
		).lean();
		if (pkg) packages.push(pkg);
	}
	await CbtPackage.updateMany(
		{ code: { $regex: '^ARC-', $nin: activePackageCodes } },
		{ $set: { isPublished: false, questionIds: [] } },
	);

	return packages;
}

/**
 * Ensures baseline curated Pustaka Materi + 3 Tryout Packages (SKD CAT, TOEFL Section-Locked, Psikotes Koran/Wartegg)
 * exist in MongoDB so the CBT module is immediately operational on first open.
 */
export async function ensureCbtBaselineSeeded(): Promise<void> {
	const existingPkgCount = await CbtPackage.countDocuments();
	if (existingPkgCount > 0) return;

	// Seed core Pustaka Materi linked to Soal CPNS archive documents
	const materiTataNegara = await CbtMaterial.findOneAndUpdate(
		{ fileName: '5.1 TWK Tata negara.pdf' },
		{
			$setOnInsert: {
				title: 'Modul TWK: Pancasila, UUD 1945 & Sistem Tata Negara',
				category: 'TWK',
				topic: 'Tata Negara',
				docType: 'MATERIAL',
				fileHash: 'seed_tata_negara_uud45',
				fileName: '5.1 TWK Tata negara.pdf',
				fileSizeBytes: 201174,
				pageCount: 15,
				contentSummary:
					'Rangkuman kedudukan Pancasila sebagai dasar negara dan sumber dari segala sumber hukum, empat pokok pikiran Pembukaan UUD 1945, serta konsep negara hukum (rechtstaat) dan pembagian kekuasaan menurut UUD NRI 1945 pasca-amandemen.',
				keyPoints: [
					'Pancasila tercantum dalam Pembukaan UUD 1945 alinea ke-4 sebagai dasar negara dan kaidah fundamental negara.',
					'Negara kesatuan Republik Indonesia menganut kedaulatan rakyat yang dilaksanakan menurut UUD (Pasal 1 ayat 2).',
					'UUD 1945 telah mengalami 4 kali amandemen (1999, 2000, 2001, 2002) dengan tetap mempertahankan Pembukaan.',
				],
				isPublished: true,
			},
		},
		{ upsert: true, new: true },
	);

	const materiTiuLogika = await CbtMaterial.findOneAndUpdate(
		{ fileName: '6.1 Tes Intelegensi Umum - TIU 01.pdf' },
		{
			$setOnInsert: {
				title: 'Modul TIU: Deret Angka, Sinonim/Antonim & Silogisme',
				category: 'TIU',
				topic: 'Logika Formil & Angka',
				docType: 'MATERIAL',
				fileHash: 'seed_tiu_logika_deret',
				fileName: '6.1 Tes Intelegensi Umum - TIU 01.pdf',
				fileSizeBytes: 384343,
				pageCount: 37,
				contentSummary:
					'Panduan pola cepat TIU meliputi identifikasi selisih bertingkat dan deret larik untuk Deret Angka, modus ponens/tollens untuk Logika Formil, serta daftar padanan sinonim/antonim baku KBBI.',
				keyPoints: [
					'Modus Ponens: Jika P maka Q; terjadi P -> maka Q. Modus Tollens: Jika P maka Q; ~Q -> maka ~P.',
					'Pada deret campuran, cek terlebih dahulu pola lompat 1 atau lompat 2 angka sebelum menghitung selisih berurutan.',
					'Negasi pernyataan berkuantor "Semua A adalah B" adalah "Ada/Beberapa A yang bukan B".',
				],
				isPublished: true,
			},
		},
		{ upsert: true, new: true },
	);

	const materiTkpEtika = await CbtMaterial.findOneAndUpdate(
		{ fileName: '7.1 Tes Karakteristik Pribadi -Tkp 01.Pdf' },
		{
			$setOnInsert: {
				title: 'Modul TKP: Integritas, Pelayanan Publik & Anti-Radikalisme',
				category: 'TKP',
				topic: 'Profesionalisme & Pelayanan Publik',
				docType: 'MATERIAL',
				fileHash: 'seed_tkp_pelayanan_publik',
				fileName: '7.1 Tes Karakteristik Pribadi -Tkp 01.Pdf',
				fileSizeBytes: 206501,
				pageCount: 31,
				contentSummary:
					'Prinsip pemilihan opsi poin 5 pada soal TKP: selalu utamakan kepatuhan prosedur/integritas, pelayanan ramah tanpa diskriminasi, solusi proaktif kolaboratif, serta keterbukaan terhadap teknologi.',
				keyPoints: [
					'Poin 5 pada aspek Integritas selalu memilih penolakan tegas terhadap suap/kecurangan tanpa kompromi.',
					'Poin 5 pada Pelayanan Publik selalu menuntaskan keluhan masyarakat sesuai SOP dengan empati dan cepat.',
					'Poin 5 pada TIK selalu mengadopsi sistem digital baru sambil mengajak/melatih rekan kerja.',
				],
				isPublished: true,
			},
		},
		{ upsert: true, new: true },
	);

	// 1. Seed Questions for SKD Package (TWK, TIU, TKP extracted/aligned from Soal CPNS)
	const skdQuestions = await CbtQuestion.insertMany([
		{
			program: 'SKD CPNS',
			subtest: 'TWK',
			topic: 'Tata Negara',
			questionType: 'MCQ_SINGLE',
			stem: 'Kedudukan Pancasila sebagai dasar negara adalah sebagai berikut, kecuali ...',
			options: [
				{
					id: 'A',
					text: 'Pancasila sebagai sumber dari segala sumber hukum Indonesia yang dijelaskan lebih lanjut ke dalam empat pokok pikiran Pembukaan UUD 1945',
				},
				{
					id: 'B',
					text: 'Mewujudkan cita-cita penguasa agar mampu mempertahankan kekuasaannya',
				},
				{
					id: 'C',
					text: 'Mewujudkan cita-cita hukum bagi hukum dasar negara, baik hukum dasar tertulis maupun tidak tertulis',
				},
				{
					id: 'D',
					text: 'Mengandung norma yang mengharuskan penyelenggara negara memegang teguh cita-cita moral rakyat yang luhur',
				},
				{
					id: 'E',
					text: 'Menjadi kaidah penuntun dalam penyusunan peraturan perundang-undangan nasional',
				},
			],
			correctOptionId: 'B',
			explanationBlocks: {
				mainExplanation:
					'Pancasila sebagai dasar negara tidak pernah dimaksudkan untuk melanggengkan kekuasaan penguasa, melainkan menjadi cita-cita hukum dan moral seluruh rakyat Indonesia.',
				distractorNote:
					'Opsi A, C, D, dan E merupakan fungsi konstitusional sah Pancasila menurut Pembukaan UUD 1945 dan UU Pembentukan Peraturan Perundang-undangan.',
				quickTrick:
					'Perhatikan kata "KECUALI" dan frasa negatif yang berpihak pada penguasa ("mempertahankan kekuasaannya").',
				referenceLabel: '8.1 TRYOUT KE-1 TWK & Pembukaan UUD 1945',
			},
			materialId: materiTataNegara._id,
			difficulty: 'EASY',
			pointsCorrect: 5,
			sourceFileName: '8.1 TRYOUT KE-1 - TWK.pdf',
		},
		{
			program: 'SKD CPNS',
			subtest: 'TWK',
			topic: 'Tata Negara',
			questionType: 'MCQ_SINGLE',
			stem: 'Sistem pemerintahan presidensial yang ditegaskan setelah Amandemen UUD NRI Tahun 1945 memiliki ciri utama yaitu ...',
			options: [
				{
					id: 'A',
					text: 'Presiden bertindak sebagai kepala negara saja sedangkan kepala pemerintahan dijabat perdana menteri',
				},
				{
					id: 'B',
					text: 'Menteri-menteri negara bertanggung jawab langsung kepada DPR sebagai lembaga legislatif',
				},
				{
					id: 'C',
					text: 'Presiden dan Wakil Presiden dipilih langsung oleh rakyat dan tidak dapat membubarkan DPR',
				},
				{
					id: 'D',
					text: 'Masa jabatan presiden ditentukan oleh hasil mosi tidak percaya parlemen',
				},
				{
					id: 'E',
					text: 'Kekuasaan yudikatif berada di bawah koordinasi Kementerian Hukum dan HAM',
				},
			],
			correctOptionId: 'C',
			explanationBlocks: {
				mainExplanation:
					'Sesuai Pasal 6A dan Pasal 7C UUD NRI 1945 hasil amandemen, Presiden dipilih langsung oleh rakyat dalam satu pasangan dan tidak dapat membekukan atau membubarkan DPR.',
				distractorNote:
					'Opsi A, B, dan D merupakan karakteristik sistem parlementer.',
				quickTrick:
					'Ingat Pasal 7C UUD 1945: Presiden tidak dapat membubarkan DPR -> ciri tetap Presidensial.',
				referenceLabel: 'Buku UUD NRI 1945 (Pasal 6A & 7C)',
			},
			materialId: materiTataNegara._id,
			difficulty: 'MEDIUM',
			pointsCorrect: 5,
			sourceFileName: '5.1 TWK Tata negara.pdf',
		},
		{
			program: 'SKD CPNS',
			subtest: 'TWK',
			topic: 'Bahasa Indonesia & EYD',
			questionType: 'MCQ_SINGLE',
			stem: 'Manakah penulisan kata baku yang sesuai dengan kaidah Ejaan Bahasa Indonesia yang Disempurnakan (EYD V)?',
			options: [
				{ id: 'A', text: 'apotik, analisa, kwitansi, resiko' },
				{ id: 'B', text: 'apotek, analisis, kuitansi, risiko' },
				{ id: 'C', text: 'apotik, analisis, kwitansi, risiko' },
				{ id: 'D', text: 'apotek, analisa, kuitansi, resiko' },
				{ id: 'E', text: 'apotek, analisis, kwitansi, resiko' },
			],
			correctOptionId: 'B',
			explanationBlocks: {
				mainExplanation:
					'Berdasarkan KBBI dan EYD V, bentuk baku adalah apotek (bukan apotik), analisis (bukan analisa), kuitansi (bukan kwitansi), dan risiko (bukan resiko).',
				distractorNote:
					'Kata "analisa", "apotik", dan "resiko" sering digunakan dalam percakapan informal tetapi tidak baku.',
				quickTrick:
					'Eliminasi cepat kata tidak baku populer: "analisa" & "resiko" langsung gugurkan opsi A, C, D, E.',
				referenceLabel:
					'Daftar Kata Tak Baku vs Baku & 5.3 TWK Bahasa Indonesia',
			},
			materialId: materiTataNegara._id,
			difficulty: 'EASY',
			pointsCorrect: 5,
			sourceFileName: '5.3 TWK Bahasa Indonesia.pdf',
		},
		{
			program: 'SKD CPNS',
			subtest: 'TIU',
			topic: 'Sinonim',
			questionType: 'MCQ_SINGLE',
			stem: 'EVOKASI memiliki persamaan makna (sinonim) yang paling tepat dengan ...',
			options: [
				{ id: 'A', text: 'Penggugah rasa' },
				{ id: 'B', text: 'Pengungsian penduduk' },
				{ id: 'C', text: 'Penilaian sepihak' },
				{ id: 'D', text: 'Perizinan resmi' },
				{ id: 'E', text: 'Perubahan bentuk' },
			],
			correctOptionId: 'A',
			explanationBlocks: {
				mainExplanation:
					'Menurut KBBI, evokasi berarti daya penggugah rasa atau kemampuan membangkitkan ingatan/emosi.',
				distractorNote:
					'Opsi B ("pengungsian") adalah pengecoh bunyi untuk kata "evakuasi", bukan "evokasi".',
				quickTrick:
					'Bedakan Evakuasi (pindah/ungsi) vs Evokasi (emosi/penggugah rasa).',
				referenceLabel: 'Soal Psikotest Sinonim Persamaan Kata.pdf',
			},
			materialId: materiTiuLogika._id,
			difficulty: 'MEDIUM',
			pointsCorrect: 5,
			sourceFileName: 'Soal Psikotest Sinonim Persamaan Kata.pdf',
		},
		{
			program: 'SKD CPNS',
			subtest: 'TIU',
			topic: 'Deret Angka',
			questionType: 'MCQ_SINGLE',
			stem: 'Tentukan dua angka berikutnya pada deret: 3, 6, 12, 15, 30, 33, ... , ...',
			options: [
				{ id: 'A', text: '36 dan 72' },
				{ id: 'B', text: '66 dan 69' },
				{ id: 'C', text: '60 dan 63' },
				{ id: 'D', text: '66 dan 132' },
				{ id: 'E', text: '39 dan 78' },
			],
			correctOptionId: 'B',
			explanationBlocks: {
				mainExplanation:
					'Pola operasi bergantian adalah x2 dan +3 secara berurutan: 3 (x2)=6, (+3)=9? Cek lagi: 3 (x2)->6, 6 (+6? tidak) -> mari cek 3 (+3)->6 (x2)->12 (+3)->15 (x2)->30 (+3)->33, maka selanjutnya (x2)->66 dan (+3)->69.',
				distractorNote:
					'Kesalahan umum (Opsi D) mengulang operasi x2 dua kali berturut-turut menjadi 132.',
				quickTrick:
					'Cek pola 2-tahap bergantian: +3, x2, +3, x2, +3 -> 33 x 2 = 66, 66 + 3 = 69.',
				referenceLabel: 'Soal Psikotest Deret Angka.pdf',
			},
			materialId: materiTiuLogika._id,
			difficulty: 'EASY',
			pointsCorrect: 5,
			sourceFileName: 'Soal Psikotest Deret Angka.pdf',
		},
		{
			program: 'SKD CPNS',
			subtest: 'TIU',
			topic: 'Logika Formil & Angka',
			questionType: 'MCQ_SINGLE',
			stem: 'Semua ASN wajib mematuhi kode etik instansi. Sebagian pegawai di unit pelayanan adalah ASN. Kesimpulan yang paling tepat adalah ...',
			options: [
				{
					id: 'A',
					text: 'Semua pegawai di unit pelayanan wajib mematuhi kode etik instansi',
				},
				{
					id: 'B',
					text: 'Sebagian pegawai di unit pelayanan tidak memiliki kode etik',
				},
				{
					id: 'C',
					text: 'Sebagian pegawai di unit pelayanan wajib mematuhi kode etik instansi',
				},
				{
					id: 'D',
					text: 'Bukan ASN tidak perlu mematuhi aturan kerja apa pun',
				},
				{
					id: 'E',
					text: 'Semua yang mematuhi kode etik adalah pegawai unit pelayanan',
				},
			],
			correctOptionId: 'C',
			explanationBlocks: {
				mainExplanation:
					'Dengan silogisme kategorik (Premis 1: Semua ASN = P, Premis 2: Sebagian Unit Pelayanan = ASN), kesimpulan sah harus tetap berkuantor eksistensial ("Sebagian"): sebagian pegawai unit pelayanan wajib mematuhi kode etik.',
				distractorNote:
					'Opsi A terlalu menggeneralisasi kata "Semua" padahal hanya "Sebagian" yang disebut ASN.',
				quickTrick:
					'Hukum Silogisme: "Semua" + "Sebagian" selalu menghasilkan kesimpulan "Sebagian".',
				referenceLabel: 'Test Logika Formil.pdf',
			},
			materialId: materiTiuLogika._id,
			difficulty: 'MEDIUM',
			pointsCorrect: 5,
			sourceFileName: 'Test Logika Formil.pdf',
		},
		{
			program: 'SKD CPNS',
			subtest: 'TKP',
			topic: 'Profesionalisme & Pelayanan Publik',
			questionType: 'MCQ_WEIGHTED',
			stem: 'Anda bertugas di loket pendaftaran rumah sakit. Seorang keluarga pasien memaksa menyerobot antrean sambil menawarkan sejumlah uang terima kasih agar berkasnya didahulukan. Sikap Anda yang paling tepat adalah ...',
			options: [
				{
					id: 'A',
					text: 'Menolaknya dengan sopan namun tegas serta mengarahkan kembali ke alur antrean resmi',
				},
				{
					id: 'B',
					text: 'Menolak uang tersebut secara halus, namun tetap membantunya di belakang agar tidak ribut',
				},
				{
					id: 'C',
					text: 'Meminta izin kepada pasien di antrean depan apakah keberatan jika disalip',
				},
				{
					id: 'D',
					text: 'Melaporkannya ke satpam sambil memarahi keluarga pasien di depan umum',
				},
				{
					id: 'E',
					text: 'Menerima uang tersebut karena berniat membantu mempercepat pasien darurat',
				},
			],
			optionWeights: { A: 5, B: 2, C: 3, D: 4, E: 1 },
			optionRationale: {
				A: '5 Poin — Integritas tinggi menolak gratifikasi sekaligus menjaga ketertiban pelayanan dengan sikap sopan.',
				B: '2 Poin — Tetap melanggar keadilan antrean publik meski menolak uang.',
				C: '3 Poin — Menghindari konflik namun tetap mengorbankan kepastian SOP pelayanan.',
				D: '4 Poin — Berintegritas menjaga SOP, tetapi memarahi di depan umum menurunkan kualitas pelayanan ramah.',
				E: '1 Poin — Melanggar kode etik gratifikasi dan penyalahgunaan wewenang.',
			},
			explanationBlocks: {
				mainExplanation:
					'Dalam dimensi Integritas & Pelayanan Publik TKP, poin tertinggi menggabungkan penolakan tegas terhadap penyimpangan dengan komunikasi yang santun dan solutif sesuai SOP.',
				distractorNote:
					'Opsi D terkesan tegas namun kehilangan unsur keramahan pelayanan publik.',
				quickTrick:
					'Formula Poin 5 TKP Layanan: Tegas SOP + Tolak Gratifikasi + Santun.',
				referenceLabel: '7.1 Tes Karakteristik Pribadi - TKP 01',
			},
			materialId: materiTkpEtika._id,
			difficulty: 'MEDIUM',
			sourceFileName: '7.1 Tes Karakteristik Pribadi -Tkp 01.Pdf',
		},
		{
			program: 'SKD CPNS',
			subtest: 'TKP',
			topic: 'Profesionalisme & Pelayanan Publik',
			questionType: 'MCQ_WEIGHTED',
			stem: 'Instansi tempat Anda bekerja meluncurkan sistem pencatatan rekam medis digital baru. Rekan kerja senior Anda tampak kesulitan mengoperasikannya dan memilih mencatat secara manual di kertas. Tindakan Anda adalah ...',
			options: [
				{
					id: 'A',
					text: 'Fokus menyelesaikan pekerjaan sendiri agar target unit tidak ikut terhambat',
				},
				{
					id: 'B',
					text: 'Menyarankan rekan tersebut membaca buku panduan PDF yang dibagikan HRD',
				},
				{
					id: 'C',
					text: 'Meluangkan waktu mendampingi dan mempraktikkan langkah penggunaannya bersama rekan tersebut',
				},
				{
					id: 'D',
					text: 'Melaporkan rekan tersebut ke kepala unit karena menolak penggunaan sistem',
				},
				{
					id: 'E',
					text: 'Meminta staf IT mengambil alih seluruh penginputan data milik rekan senior tersebut',
				},
			],
			optionWeights: { A: 2, B: 4, C: 5, D: 3, E: 1 },
			optionRationale: {
				A: '2 Poin — Bekerja sendiri tanpa membantu keselarasan tim terhadap transformasi digital.',
				B: '4 Poin — Memberi arahan benar namun kurang proaktif mendampingi langsung.',
				C: '5 Poin — Menggabungkan adopsi TIK dengan jejaring kerja kolaboratif aktif.',
				D: '3 Poin — Terlalu cepat mengeskalasi sebelum memberi dukungan rekan sejawat.',
				E: '1 Poin — Tidak menyelesaikan akar masalah kompetensi dan membebani unit lain.',
			},
			explanationBlocks: {
				mainExplanation:
					'Aspek Teknologi Informasi & Jejaring Kerja menuntut ASN tidak hanya cakap memakai sistem digital, tetapi proaktif memfasilitasi rekan kerja agar transisi berjalan sukses.',
				distractorNote:
					'Opsi B baik, namun pendampingan praktik langsung bernilai lebih tinggi daripada sekadar menyuruh membaca.',
				quickTrick: 'Pilih aksi yang mendampingi langsung + kolaboratif.',
				referenceLabel: '7.1 Tes Karakteristik Pribadi - TKP 01',
			},
			materialId: materiTkpEtika._id,
			difficulty: 'EASY',
			sourceFileName: '7.1 Tes Karakteristik Pribadi -Tkp 01.Pdf',
		},
	]);

	// 2. Seed Passage Question for Section-Locked TOEFL/English Package
	const readingQs = await CbtQuestion.insertMany([
		{
			program: 'Bahasa Inggris & TOEFL',
			subtest: 'ENGLISH',
			topic: 'Reading & Structure',
			questionType: 'PASSAGE_GROUP',
			passageText:
				'Electronic Health Records (EHR) have transformed hospital clinical workflows by unifying patient histories, laboratory results, and prescription orders into real-time digital systems. While initial adoption requires structured staff training and robust cybersecurity controls, long-term studies consistently demonstrate measurable reductions in medication errors and duplicate diagnostic imaging.',
			stem: 'According to the passage, what is required during the early stage of Electronic Health Record adoption?',
			options: [
				{ id: 'A', text: 'Eliminating all paper forms within 24 hours' },
				{
					id: 'B',
					text: 'Structured staff training and strong cybersecurity controls',
				},
				{
					id: 'C',
					text: 'Replacing laboratory technicians with automated scanners',
				},
				{ id: 'D', text: 'Reducing the number of clinical diagnostic tests' },
			],
			correctOptionId: 'B',
			explanationBlocks: {
				mainExplanation:
					'Kalimat kedua secara eksplisit menyatakan: "While initial adoption requires structured staff training and robust cybersecurity controls..."',
				distractorNote:
					'Opsi D mencampuradukkan dampak jangka panjang ("reductions in duplicate imaging") sebagai syarat tahap awal.',
				quickTrick:
					'Cari kata kunci pertanyaan ("early stage" = "initial adoption") di paragraf.',
				referenceLabel: 'Test Reading.pdf & Tutorial general english',
			},
			difficulty: 'MEDIUM',
			pointsCorrect: 5,
			sourceFileName: 'Test Reading.pdf',
		},
		{
			program: 'Bahasa Inggris & TOEFL',
			subtest: 'ENGLISH',
			topic: 'Reading & Structure',
			questionType: 'PASSAGE_GROUP',
			passageText:
				'Electronic Health Records (EHR) have transformed hospital clinical workflows by unifying patient histories, laboratory results, and prescription orders into real-time digital systems. While initial adoption requires structured staff training and robust cybersecurity controls, long-term studies consistently demonstrate measurable reductions in medication errors and duplicate diagnostic imaging.',
			stem: 'Which benefit is highlighted in the long-term studies mentioned in the text?',
			options: [
				{
					id: 'A',
					text: 'Lower medication errors and fewer repeated diagnostic scans',
				},
				{ id: 'B', text: 'Zero cybersecurity threats on internal networks' },
				{ id: 'C', text: 'Automatic diagnosis without physician review' },
				{ id: 'D', text: 'Complete removal of laboratory departments' },
			],
			correctOptionId: 'A',
			explanationBlocks: {
				mainExplanation:
					'Frasa "measurable reductions in medication errors and duplicate diagnostic imaging" diparafrase secara tepat oleh opsi A.',
				distractorNote:
					'Opsi B bersifat absolut ("Zero threats") yang tidak didukung teks.',
				quickTrick:
					'Cocokkan sinonim "duplicate imaging" -> "repeated diagnostic scans".',
				referenceLabel: 'Soal Toefl-01.pdf',
			},
			difficulty: 'EASY',
			pointsCorrect: 5,
			sourceFileName: 'Soal Toefl-01.pdf',
		},
	]);

	// 3. Seed Kraepelin (Tes Koran) & Wartegg Canvas questions for Psikotes Package
	const makeCol = (idx: number, digits: number[]) => ({
		columnIndex: idx,
		digits,
		expectedUnits: digits.slice(0, -1).map((d, i) => (d + digits[i + 1]) % 10),
	});

	const psikotesQs = await CbtQuestion.insertMany([
		{
			program: 'Psikotes Lanjutan',
			subtest: 'PSIKOTES',
			topic: 'Tes Koran (Kraepelin/Pauli)',
			questionType: 'KRAEPELIN_COLUMN',
			stem: 'Jumlahkan dua angka yang berdekatan secara vertikal dalam setiap kolom, lalu ketikkan HANYA digit satuannya (0–9). Kolom berpindah otomatis ketika timer interval habis.',
			kraepelinColumns: [
				makeCol(0, [4, 7, 8, 5, 9, 3, 6, 8, 2]),
				makeCol(1, [6, 9, 4, 7, 8, 5, 2, 9, 4]),
				makeCol(2, [3, 8, 5, 6, 9, 7, 4, 3, 8]),
			],
			explanationBlocks: {
				mainExplanation:
					'Penilaian Tes Koran mengukur kecepatan (jumlah butir terisi), ketelitian (akurasi penjumlahan satuan), dan konsistensi stabilitas kerja antar kolom.',
				quickTrick:
					'Jika penjumlahan bernilai 15, cukup tekan angka 5 (digit satuan).',
				referenceLabel: 'Soal Psikotest Koran.pdf',
			},
			difficulty: 'MEDIUM',
			pointsCorrect: 1,
			sourceFileName: 'Soal Psikotest Koran.pdf',
		},
		{
			program: 'Psikotes Lanjutan',
			subtest: 'PSIKOTES',
			topic: 'Wartegg Test & Tes Menggambar',
			questionType: 'DRAWING_CANVAS',
			stem: 'Lanjutkan stimulus garis/titik pada kotak kanvas menjadi objek gambar yang bermakna dan utuh sesuai kaidah Wartegg Test.',
			drawingStimulusConfig: {
				preset: 'wartegg_8',
				boxes: [
					{ id: 1, promptHint: 'Titik tengah (Self / Fokus)', seedType: 'dot' },
					{
						id: 2,
						promptHint: 'Garis melengkung (Emosi / Relasi)',
						seedType: 'wave',
					},
					{ id: 3, promptHint: 'Tiga garis naik (Ambisi)', seedType: 'bars' },
					{
						id: 4,
						promptHint: 'Kotak hitam kecil (Beban/Ketahanan)',
						seedType: 'square',
					},
				],
			},
			explanationBlocks: {
				mainExplanation:
					'Tes Wartegg mengevaluasi konsistensi karakter, dinamika emosi, adaptasi, serta kemampuan penyelesaian masalah secara proyektif.',
				quickTrick:
					'Jangan mengulang objek yang identik di banyak kotak; jaga keragaman hidup & struktur.',
				referenceLabel: 'Wartegg_test.pdf & Test Menggambar.pdf',
			},
			difficulty: 'MEDIUM',
			pointsCorrect: 0,
			sourceFileName: 'Wartegg_test.pdf',
		},
	]);

	// Create 3 Published Packages covering all timer modes & question types
	await CbtPackage.insertMany([
		{
			title: 'Simulasi CAT SKD CPNS — TWK, TIU & TKP (Archive Pack)',
			code: 'SKD-CAT-CORE-01',
			program: 'SKD CPNS',
			description:
				'Paket simulasi standar CAT BKN dengan Global Pool Timer (100 menit bebas berpindah subtes), skoring gradasi TKP 1–5, ambang batas resmi (TWK 65 / TIU 80 / TKP 166), dan pembahasan deep-link materi Soal CPNS.',
			timerMode: 'GLOBAL_POOL',
			durationSeconds: 6000,
			sections: [
				{ name: 'Tes Wawasan Kebangsaan (TWK)', subtest: 'TWK' },
				{ name: 'Tes Intelegensi Umum (TIU)', subtest: 'TIU' },
				{ name: 'Tes Karakteristik Pribadi (TKP)', subtest: 'TKP' },
			],
			passingGrades: SKD_PASSING_GRADES,
			questionIds: skdQuestions.map((q) => q._id),
			antiCheatMaxViolations: 3,
			isPublished: true,
		},
		{
			title: 'Simulasi TOEFL Reading & Bahasa Inggris (Section-Locked)',
			code: 'ENG-TOEFL-LOCK-01',
			program: 'Bahasa Inggris & TOEFL',
			description:
				'Simulasi Reading Comprehension menggunakan mode tampilan Split-Screen wacana dan Section-Locked Timer per bagian.',
			timerMode: 'SECTION_LOCKED',
			durationSeconds: 1800,
			sections: [
				{
					name: 'Reading Comprehension',
					subtest: 'ENGLISH',
					durationSeconds: 1800,
				},
			],
			passingGrades: {},
			questionIds: readingQs.map((q) => q._id),
			antiCheatMaxViolations: 3,
			isPublished: true,
		},
		{
			title: 'Psikotes Lanjutan: Tes Koran (Kraepelin) & Wartegg Canvas',
			code: 'PSI-ADV-INTERVAL-01',
			program: 'Psikotes Lanjutan',
			description:
				'Tes kecepatan & ketelitian berkolom (Rapid Interval Timer 20 detik/kolom) serta stimulus kanvas proyektif Wartegg 4-kuadran.',
			timerMode: 'RAPID_INTERVAL',
			durationSeconds: 300,
			intervalSeconds: 20,
			sections: [{ name: 'Psikotes Kraepelin & Wartegg', subtest: 'PSIKOTES' }],
			passingGrades: {},
			questionIds: psikotesQs.map((q) => q._id),
			antiCheatMaxViolations: 5,
			isPublished: true,
		},
	]);
}
