import type { CbtQuestionLike } from '~/server/utils/cbt-engine';

const BOX_WRAP = (inner: string, size = 100) =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="block">${inner}</svg>`;

function cellBox(inner: string, label?: string) {
	return `<div class="flex flex-col items-center gap-1"><div class="border border-gray-400 rounded-lg bg-white p-1">${BOX_WRAP(inner, 84)}</div>${label ? `<span class="text-[11px] font-bold text-gray-600">${label}</span>` : ''}</div>`;
}

function analogyStem(svgA: string, svgB: string, svgC: string): string {
	return `<div class="flex flex-wrap items-center justify-center gap-2 sm:gap-3 py-1">
		${cellBox(svgA, 'Gambar 1')}
		<span class="text-lg font-extrabold text-gray-600">→</span>
		${cellBox(svgB, 'Gambar 2')}
		<span class="text-lg font-extrabold text-emerald-700 mx-1">::</span>
		${cellBox(svgC, 'Gambar 3')}
		<span class="text-lg font-extrabold text-gray-600">→</span>
		<div class="w-[94px] h-[94px] rounded-lg border-2 border-dashed border-emerald-500 bg-emerald-50 flex items-center justify-center text-2xl font-extrabold text-emerald-700">?</div>
	</div>`;
}

function seriesStem(svgs: string[]): string {
	const items = svgs
		.map(
			(s, idx) =>
				`${cellBox(s, `Pola ${idx + 1}`)}<span class="text-base font-bold text-gray-500">→</span>`,
		)
		.join('');
	return `<div class="flex flex-wrap items-center justify-center gap-2 py-1">
		${items}
		<div class="flex flex-col items-center gap-1">
			<div class="w-[94px] h-[94px] rounded-lg border-2 border-dashed border-emerald-500 bg-emerald-50 flex items-center justify-center text-2xl font-extrabold text-emerald-700">?</div>
			<span class="text-[11px] font-bold text-emerald-700">Pola 5</span>
		</div>
	</div>`;
}

function arrowSvg(angleDeg: number, filled: boolean, hasCircleCenter: boolean): string {
	const fill = filled ? '#111827' : '#ffffff';
	const innerDot = hasCircleCenter
		? `<circle cx="42" cy="42" r="5" fill="${filled ? '#ffffff' : '#111827'}" />`
		: '';
	return `<g transform="rotate(${angleDeg} 42 42)">
		<polygon points="42,10 66,36 52,36 52,72 32,72 32,36 18,36" fill="${fill}" stroke="#111827" stroke-width="3" stroke-linejoin="round" />
		${innerDot}
	</g>`;
}

function polygonWithDots(sides: number, dots: number): string {
	const cx = 42;
	const cy = 42;
	const r = 30;
	const pts: string[] = [];
	for (let i = 0; i < sides; i++) {
		const a = -Math.PI / 2 + (i * 2 * Math.PI) / sides;
		pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
	}
	const dotOffsets: Record<number, Array<[number, number]>> = {
		1: [[42, 42]],
		2: [[34, 42], [50, 42]],
		3: [[42, 34], [34, 48], [50, 48]],
		4: [[34, 34], [50, 34], [34, 50], [50, 50]],
		5: [[42, 31], [32, 41], [52, 41], [35, 51], [49, 51]],
	};
	const dotEls = (dotOffsets[dots] || [])
		.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.4" fill="#111827" />`)
		.join('');
	return `<polygon points="${pts.join(' ')}" fill="#ffffff" stroke="#111827" stroke-width="2.8" />${dotEls}`;
}

function grid3x3Svg(circlePos: [number, number], squarePos: [number, number]): string {
	let lines = '';
	for (let i = 1; i < 3; i++) {
		const p = 12 + i * 20;
		lines += `<line x1="${p}" y1="12" x2="${p}" y2="72" stroke="#9ca3af" stroke-width="1.5" />`;
		lines += `<line x1="12" y1="${p}" x2="72" y2="${p}" stroke="#9ca3af" stroke-width="1.5" />`;
	}
	const cx = 12 + circlePos[0] * 20 + 10;
	const cy = 12 + circlePos[1] * 20 + 10;
	const sx = 12 + squarePos[0] * 20 + 4.5;
	const sy = 12 + squarePos[1] * 20 + 4.5;
	return `<rect x="12" y="12" width="60" height="60" fill="#ffffff" stroke="#111827" stroke-width="2.2" />
		${lines}
		<circle cx="${cx}" cy="${cy}" r="6.2" fill="#059669" />
		<rect x="${sx}" y="${sy}" width="11" height="11" fill="#111827" />`;
}

function pieSectorsSvg(filledCount: number): string {
	const cx = 42;
	const cy = 42;
	const r = 30;
	let paths = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#ffffff" stroke="#111827" stroke-width="2.5" />`;
	for (let i = 0; i < 8; i++) {
		const a1 = -Math.PI / 2 + (i * Math.PI) / 4;
		const a2 = a1 + Math.PI / 4;
		const x1 = (cx + r * Math.cos(a1)).toFixed(1);
		const y1 = (cy + r * Math.sin(a1)).toFixed(1);
		const x2 = (cx + r * Math.cos(a2)).toFixed(1);
		const y2 = (cy + r * Math.sin(a2)).toFixed(1);
		if (i < filledCount) {
			paths += `<path d="M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2} Z" fill="#111827" stroke="#ffffff" stroke-width="1" />`;
		}
		paths += `<line x1="${cx}" y1="${cy}" x2="${x1}" y2="${y1}" stroke="#6b7280" stroke-width="1.2" />`;
	}
	return paths;
}

function clockHandSvg(angleDeg: number, filledHead: boolean): string {
	const rad = ((angleDeg - 90) * Math.PI) / 180;
	const x2 = 42 + 24 * Math.cos(rad);
	const y2 = 42 + 24 * Math.sin(rad);
	return `<circle cx="42" cy="42" r="31" fill="#ffffff" stroke="#d1d5db" stroke-width="1.5" stroke-dasharray="3 3" />
		<circle cx="42" cy="42" r="3" fill="#111827" />
		<line x1="42" y1="42" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#111827" stroke-width="3" />
		<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="6" fill="${filledHead ? '#111827' : '#ffffff'}" stroke="#111827" stroke-width="2.4" />`;
}

function branchSvg(cornerIdx: number, bars: number): string {
	const corners: Array<[number, number]> = [
		[20, 20],
		[64, 20],
		[64, 64],
		[20, 64],
	];
	const [dx, dy] = corners[cornerIdx % 4];
	let barLines = '';
	for (let i = 0; i < bars; i++) {
		const y = 58 - i * 8;
		barLines += `<line x1="28" y1="${y}" x2="56" y2="${y}" stroke="#111827" stroke-width="2.8" stroke-linecap="round" />`;
	}
	return `<rect x="8" y="8" width="68" height="68" rx="6" fill="#ffffff" stroke="#374151" stroke-width="2" />
		<circle cx="${dx}" cy="${dy}" r="5.5" fill="#059669" />
		${barLines}`;
}

function isoCubeSvg(topSym: string, leftSym: string, rightSym: string): string {
	return `<polygon points="42,10 72,26 42,42 12,26" fill="#f9fafb" stroke="#111827" stroke-width="2" />
		<polygon points="12,26 42,42 42,74 12,58" fill="#f3f4f6" stroke="#111827" stroke-width="2" />
		<polygon points="42,42 72,26 72,58 42,74" fill="#e5e7eb" stroke="#111827" stroke-width="2" />
		<text x="42" y="30" text-anchor="middle" font-size="14" font-weight="bold" fill="#111827">${topSym}</text>
		<text x="27" y="54" text-anchor="middle" font-size="14" font-weight="bold" fill="#111827">${leftSym}</text>
		<text x="57" y="54" text-anchor="middle" font-size="14" font-weight="bold" fill="#111827">${rightSym}</text>`;
}

export const TIU_FIGURAL_QUESTIONS: Array<CbtQuestionLike & { questionNumber: number }> = [
	{
		questionNumber: 24,
		subtest: 'TIU',
		topic: 'TIU Figural — Analogi Gambar',
		questionType: 'MCQ_SINGLE',
		difficulty: 'HARD',
		stem: 'Soal 24 (Analogi Gambar): Amati perubahan pola dari Gambar 1 menjadi Gambar 2, lalu tentukan gambar yang tepat untuk menggantikan tanda tanya (?) dari Gambar 3!',
		stemSvg: analogyStem(
			arrowSvg(-90, true, false),
			arrowSvg(0, false, true),
			arrowSvg(0, true, false),
		),
		options: [
			{ id: 'A', text: 'Panah Kiri Hitam', svg: BOX_WRAP(arrowSvg(-90, true, false), 80) },
			{ id: 'B', text: 'Panah Bawah Putih + Titik', svg: BOX_WRAP(arrowSvg(180, false, true), 80) },
			{ id: 'C', text: 'Panah Kanan Putih + Titik', svg: BOX_WRAP(arrowSvg(90, false, true), 80) },
			{ id: 'D', text: 'Panah Kanan Hitam Polos', svg: BOX_WRAP(arrowSvg(90, true, false), 80) },
			{ id: 'E', text: 'Panah Atas Putih + Titik', svg: BOX_WRAP(arrowSvg(0, false, true), 80) },
		],
		correctOptionId: 'C',
		explanationBlocks: {
			mainExplanation:
				'Dari Gambar 1 (panah menunjuk kiri, isi hitam) ke Gambar 2 (panah menunjuk atas, outline putih dengan lingkaran hitam di tengah), terjadi tiga transformasi sekaligus: (1) rotasi 90° searah jarum jam, (2) inversi warna isi dari hitam menjadi putih, dan (3) penambahan lingkaran hitam di pusat panah.',
			distractorNote:
				'Opsi B berotasi 180°, opsi D tidak membalik warna maupun menambah lingkaran pusat, sedangkan opsi E gagal merotasi Gambar 3.',
			quickTrick:
				'Gambar 3 menunjuk atas (0°). Putar 90° searah jarum jam → menunjuk kanan (C/D), lalu balik warna menjadi putih + titik → C.',
			referenceLabel: 'TIU Figural HOTS CPNS 2026',
		},
	},
	{
		questionNumber: 25,
		subtest: 'TIU',
		topic: 'TIU Figural — Analogi Gambar',
		questionType: 'MCQ_SINGLE',
		difficulty: 'HARD',
		stem: 'Soal 25 (Analogi Poligon & Elemen): Tentukan gambar yang paling tepat menggantikan tanda tanya (?) berdasarkan relasi Gambar 1 → Gambar 2!',
		stemSvg: analogyStem(
			polygonWithDots(3, 4),
			polygonWithDots(4, 3),
			polygonWithDots(5, 3),
		),
		options: [
			{ id: 'A', text: 'Segilima • 2 Titik', svg: BOX_WRAP(polygonWithDots(5, 2), 80) },
			{ id: 'B', text: 'Segienam • 2 Titik', svg: BOX_WRAP(polygonWithDots(6, 2), 80) },
			{ id: 'C', text: 'Segienam • 3 Titik', svg: BOX_WRAP(polygonWithDots(6, 3), 80) },
			{ id: 'D', text: 'Segienam • 1 Titik', svg: BOX_WRAP(polygonWithDots(6, 1), 80) },
			{ id: 'E', text: 'Segiempat • 2 Titik', svg: BOX_WRAP(polygonWithDots(4, 2), 80) },
		],
		correctOptionId: 'B',
		explanationBlocks: {
			mainExplanation:
				'Gambar 1 memiliki poligon 3 sisi (segitiga) dengan 4 titik di dalam, berubah menjadi Gambar 2 dengan poligon 4 sisi (persegi) dan 3 titik. Polanya adalah jumlah sisi bertambah +1 dan jumlah titik berkurang -1. Pada Gambar 3 (segilima = 5 sisi, 3 titik), hasilnya harus poligon 6 sisi (segienam) dengan 2 titik.',
			distractorNote:
				'Opsi A mempertahankan jumlah sisi tetap 5; opsi C tidak mengurangi jumlah titik; opsi D mengurangi 2 titik sekaligus.',
			quickTrick: 'Hitung Sisi (+1) dan Titik (-1): (5+1 = 6 sisi) & (3-1 = 2 titik) → B.',
			referenceLabel: 'TIU Figural HOTS CPNS 2026',
		},
	},
	{
		questionNumber: 26,
		subtest: 'TIU',
		topic: 'TIU Figural — Analogi Gambar',
		questionType: 'MCQ_SINGLE',
		difficulty: 'HARD',
		stem: 'Soal 26 (Analogi Pencerminan & Diagonal): Tentukan gambar yang sesuai untuk posisi tanda tanya (?) pada Gambar 3 → ? berikut!',
		stemSvg: analogyStem(
			`<rect x="10" y="10" width="64" height="64" fill="#fff" stroke="#111827" stroke-width="2.2"/><line x1="10" y1="74" x2="74" y2="10" stroke="#111827" stroke-width="2.5"/><circle cx="24" cy="24" r="6" fill="#059669"/><rect x="54" y="54" width="12" height="12" fill="#111827"/>`,
			`<rect x="10" y="10" width="64" height="64" fill="#fff" stroke="#111827" stroke-width="2.2"/><line x1="10" y1="10" x2="74" y2="74" stroke="#111827" stroke-width="2.5"/><circle cx="60" cy="24" r="6" fill="#059669"/><rect x="18" y="54" width="12" height="12" fill="#111827"/>`,
			`<rect x="10" y="10" width="64" height="64" fill="#fff" stroke="#111827" stroke-width="2.2"/><path d="M22,22 A20,20 0 0,1 22,62" fill="none" stroke="#111827" stroke-width="3"/><path d="M52,58 L66,58 M59,51 L59,65" stroke="#059669" stroke-width="3"/>`,
		),
		options: [
			{ id: 'A', text: 'Pola A', svg: BOX_WRAP(`<rect x="10" y="10" width="64" height="64" fill="#fff" stroke="#111827" stroke-width="2.2"/><path d="M62,22 A20,20 0 0,0 62,62" fill="none" stroke="#111827" stroke-width="3"/><path d="M52,58 L66,58 M59,51 L59,65" stroke="#059669" stroke-width="3"/>`, 80) },
			{ id: 'B', text: 'Pola B', svg: BOX_WRAP(`<rect x="10" y="10" width="64" height="64" fill="#fff" stroke="#111827" stroke-width="2.2"/><path d="M22,22 A20,20 0 0,1 22,62" fill="none" stroke="#111827" stroke-width="3"/><path d="M18,58 L32,58 M25,51 L25,65" stroke="#059669" stroke-width="3"/>`, 80) },
			{ id: 'C', text: 'Pola C', svg: BOX_WRAP(`<rect x="10" y="10" width="64" height="64" fill="#fff" stroke="#111827" stroke-width="2.2"/><path d="M62,22 A20,20 0 0,0 62,62" fill="none" stroke="#111827" stroke-width="3"/><path d="M18,24 L32,24 M25,17 L25,31" stroke="#059669" stroke-width="3"/>`, 80) },
			{ id: 'D', text: 'Pola D', svg: BOX_WRAP(`<rect x="10" y="10" width="64" height="64" fill="#fff" stroke="#111827" stroke-width="2.2"/><path d="M62,22 A20,20 0 0,0 62,62" fill="none" stroke="#111827" stroke-width="3"/><path d="M18,58 L32,58 M25,51 L25,65" stroke="#059669" stroke-width="3"/>`, 80) },
			{ id: 'E', text: 'Pola E', svg: BOX_WRAP(`<rect x="10" y="10" width="64" height="64" fill="#fff" stroke="#111827" stroke-width="2.2"/><path d="M22,62 A20,20 0 0,1 62,62" fill="none" stroke="#111827" stroke-width="3"/><path d="M18,58 L32,58 M25,51 L25,65" stroke="#059669" stroke-width="3"/>`, 80) },
		],
		correctOptionId: 'D',
		explanationBlocks: {
			mainExplanation:
				'Hubungan Gambar 1 → Gambar 2 adalah pencerminan horizontal (kiri ↔ kanan): diagonal "/" menjadi "\\", lingkaran kiri-atas pindah ke kanan-atas, kotak kanan-bawah pindah ke kiri-bawah. Menerapkan pencerminan horizontal pada Gambar 3 memindahkan lengkung di sisi kiri ke sisi kanan dengan arah terbuka terbalik, serta memindahkan tanda "+" dari kanan-bawah ke kiri-bawah.',
			distractorNote:
				'Opsi A tidak memindahkan tanda "+"; opsi C memindahkan "+" ke atas (bukan pencerminan horizontal murni).',
			quickTrick: 'Cermin kiri-kanan membalik posisi X tanpa mengubah posisi Y (atas/bawah tetap).',
			referenceLabel: 'TIU Figural HOTS CPNS 2026',
		},
	},
	{
		questionNumber: 27,
		subtest: 'TIU',
		topic: 'TIU Figural — Ketidaksamaan Gambar',
		questionType: 'MCQ_SINGLE',
		difficulty: 'HARD',
		stem: 'Soal 27 (Ketidaksamaan Gambar): Dari lima gambar berikut, manakah SATU gambar yang memiliki pola hubungan berbeda dari keempat gambar lainnya?',
		options: [
			{
				id: 'A',
				text: 'Gambar A',
				svg: BOX_WRAP(`<line x1="20" y1="62" x2="60" y2="22" stroke="#111827" stroke-width="3"/><polygon points="62,20 48,22 60,34" fill="#111827"/><circle cx="64" cy="18" r="5" fill="#059669"/>`, 80),
			},
			{
				id: 'B',
				text: 'Gambar B',
				svg: BOX_WRAP(`<line x1="20" y1="22" x2="60" y2="62" stroke="#111827" stroke-width="3"/><polygon points="62,64 60,50 48,62" fill="#111827"/><circle cx="64" cy="66" r="5" fill="#059669"/>`, 80),
			},
			{
				id: 'C',
				text: 'Gambar C',
				svg: BOX_WRAP(`<line x1="60" y1="22" x2="20" y2="62" stroke="#111827" stroke-width="3"/><polygon points="18,64 32,62 20,50" fill="#111827"/><circle cx="16" cy="66" r="5" fill="#059669"/>`, 80),
			},
			{
				id: 'D',
				text: 'Gambar D',
				svg: BOX_WRAP(`<line x1="18" y1="42" x2="60" y2="42" stroke="#111827" stroke-width="3"/><polygon points="66,42 52,34 52,50" fill="#111827"/><circle cx="14" cy="42" r="5" fill="#059669"/>`, 80),
			},
			{
				id: 'E',
				text: 'Gambar E',
				svg: BOX_WRAP(`<line x1="42" y1="64" x2="42" y2="22" stroke="#111827" stroke-width="3"/><polygon points="42,16 34,30 50,30" fill="#111827"/><circle cx="42" cy="12" r="5" fill="#059669"/>`, 80),
			},
		],
		correctOptionId: 'D',
		explanationBlocks: {
			mainExplanation:
				'Pada gambar A, B, C, dan E, lingkaran hijau selalu berada tepat di depan MATA panah (mengikuti arah tunjuk panah). Hanya pada Gambar D lingkaran hijau diletakkan di belakang EKOR panah.',
			distractorNote:
				'Penguji sering mengecoh peserta dengan mengubah arah absolut panah (diagonal vs horizontal), padahal relasi internal elemen (lingkaran di kepala vs ekor panah) yang menentukan.',
			quickTrick: 'Jangan tertipu orientasi absolut; cek relasi kepala panah ↔ posisi lingkaran hijau.',
			referenceLabel: 'TIU Figural HOTS CPNS 2026',
		},
	},
	{
		questionNumber: 28,
		subtest: 'TIU',
		topic: 'TIU Figural — Ketidaksamaan Gambar',
		questionType: 'MCQ_SINGLE',
		difficulty: 'MEDIUM',
		stem: 'Soal 28 (Ketidaksamaan Poligon & Titik): Temukan SATU gambar yang menyimpang dari aturan kesesuaian bentuk dan jumlah elemen di dalamnya!',
		options: [
			{ id: 'A', text: 'Segitiga (3) • 3 Titik', svg: BOX_WRAP(polygonWithDots(3, 3), 80) },
			{ id: 'B', text: 'Persegi (4) • 4 Titik', svg: BOX_WRAP(polygonWithDots(4, 4), 80) },
			{ id: 'C', text: 'Segilima (5) • 5 Titik', svg: BOX_WRAP(polygonWithDots(5, 5), 80) },
			{ id: 'D', text: 'Segienam (6) • 4 Titik', svg: BOX_WRAP(polygonWithDots(6, 4), 80) },
			{ id: 'E', text: 'Belah Ketupat (4) • 4 Titik', svg: BOX_WRAP(`<polygon points="42,12 72,42 42,72 12,42" fill="#fff" stroke="#111827" stroke-width="2.8"/><circle cx="42" cy="31" r="3.4" fill="#111827"/><circle cx="31" cy="42" r="3.4" fill="#111827"/><circle cx="53" cy="42" r="3.4" fill="#111827"/><circle cx="42" cy="53" r="3.4" fill="#111827"/>`, 80) },
		],
		correctOptionId: 'D',
		explanationBlocks: {
			mainExplanation:
				'Aturan konsisten pada empat gambar (A, B, C, E) adalah jumlah titik di dalam bangun selalu SAMA DENGAN jumlah sisi poligon tersebut (3 sisi = 3 titik, 4 sisi = 4 titik, 5 sisi = 5 titik). Pada Gambar D, segienam (6 sisi) hanya berisi 4 titik.',
			distractorNote: 'Opsi E berbentuk belah ketupat, tetapi tetap bersisi 4 dengan 4 titik sehingga memenuhi aturan.',
			quickTrick: 'Bandingkan (Jumlah Sisi Poligon) == (Jumlah Titik Dalam).',
			referenceLabel: 'TIU Figural HOTS CPNS 2026',
		},
	},
	{
		questionNumber: 29,
		subtest: 'TIU',
		topic: 'TIU Figural — Ketidaksamaan Rotasi 2D',
		questionType: 'MCQ_SINGLE',
		difficulty: 'HARD',
		stem: 'Soal 29 (Ketidaksamaan Rotasi Bentuk L): Empat gambar berikut adalah hasil rotasi dari satu bangun yang sama, sedangkan SATU gambar adalah hasil pencerminan (terbalik). Manakah gambar yang berbeda?',
		options: [
			{
				id: 'A',
				text: 'Rotasi 0°',
				svg: BOX_WRAP(`<polygon points="24,16 38,16 38,54 62,54 62,68 24,68" fill="#111827"/>`, 80),
			},
			{
				id: 'B',
				text: 'Rotasi 90° CW',
				svg: BOX_WRAP(`<g transform="rotate(90 42 42)"><polygon points="24,16 38,16 38,54 62,54 62,68 24,68" fill="#111827"/></g>`, 80),
			},
			{
				id: 'C',
				text: 'Rotasi 180°',
				svg: BOX_WRAP(`<g transform="rotate(180 42 42)"><polygon points="24,16 38,16 38,54 62,54 62,68 24,68" fill="#111827"/></g>`, 80),
			},
			{
				id: 'D',
				text: 'Rotasi 270° CW',
				svg: BOX_WRAP(`<g transform="rotate(270 42 42)"><polygon points="24,16 38,16 38,54 62,54 62,68 24,68" fill="#111827"/></g>`, 80),
			},
			{
				id: 'E',
				text: 'Pencerminan',
				svg: BOX_WRAP(`<polygon points="56,16 42,16 42,54 18,54 18,68 56,68" fill="#111827"/>`, 80),
			},
		],
		correctOptionId: 'E',
		explanationBlocks: {
			mainExplanation:
				'Jika Anda menyusuri bangun huruf "L" asli (A) dari ujung batang panjang menuju kaki pendeknya, Anda akan berbelok 90° ke arah BERLAWANAN JARUM JAM (kiri). Pada B, C, dan D (rotasi 90°, 180°, 270°), arah belokan dari batang panjang ke kaki pendek tetap ke kiri. Hanya pada E arah belokan berubah ke kanan (hasil pencerminan).',
			distractorNote: 'Putar kepala atau ikuti jalur dari ujung panjang ke kaki pendek.',
			quickTrick: 'Telusuri dari ujung tangkai panjang ke kaki pendek: A–D belok kiri, E belok kanan!',
			referenceLabel: 'TIU Figural HOTS CPNS 2026',
		},
	},
	{
		questionNumber: 30,
		subtest: 'TIU',
		topic: 'TIU Figural — Serial Gambar',
		questionType: 'MCQ_SINGLE',
		difficulty: 'MEDIUM',
		stem: 'Soal 30 (Deret Rotasi & Warna): Perhatikan urutan keempat pola di bawah ini, lalu pilih gambar yang tepat untuk Pola 5!',
		stemSvg: seriesStem([
			clockHandSvg(0, true),
			clockHandSvg(45, false),
			clockHandSvg(90, true),
			clockHandSvg(135, false),
		]),
		options: [
			{ id: 'A', text: '180° • Hitam', svg: BOX_WRAP(clockHandSvg(180, true), 80) },
			{ id: 'B', text: '180° • Putih', svg: BOX_WRAP(clockHandSvg(180, false), 80) },
			{ id: 'C', text: '225° • Hitam', svg: BOX_WRAP(clockHandSvg(225, true), 80) },
			{ id: 'D', text: '135° • Hitam', svg: BOX_WRAP(clockHandSvg(135, true), 80) },
			{ id: 'E', text: '270° • Putih', svg: BOX_WRAP(clockHandSvg(270, false), 80) },
		],
		correctOptionId: 'A',
		explanationBlocks: {
			mainExplanation:
				'Jarum berputar +45° searah jarum jam pada setiap langkah (0° → 45° → 90° → 135° → 180°), sekaligus warna bulatan ujung bergantian Hitam → Putih → Hitam → Putih → Hitam.',
			distractorNote: 'Opsi B sudutnya benar (180°) tetapi salah warna bulatan; opsi C meloncat +90°.',
			quickTrick: 'Sudut +45° setiap pola & warna selang-seling: 135°+45° = 180° (bawah) + Hitam → A.',
			referenceLabel: 'TIU Figural HOTS CPNS 2026',
		},
	},
	{
		questionNumber: 31,
		subtest: 'TIU',
		topic: 'TIU Figural — Serial Grid 3x3',
		questionType: 'MCQ_SINGLE',
		difficulty: 'HARD',
		stem: 'Soal 31 (Deret Pergerakan Grid 3x3): Amati pergerakan Lingkaran Hijau dan Kotak Hitam pada grid 3×3 berikut, lalu tentukan posisi Pola 5!',
		stemSvg: seriesStem([
			grid3x3Svg([0, 0], [1, 0]),
			grid3x3Svg([2, 0], [1, 1]),
			grid3x3Svg([2, 2], [1, 2]),
			grid3x3Svg([0, 2], [1, 0]),
		]),
		options: [
			{ id: 'A', text: 'Lingkaran Kiri-Atas • Kotak Bawah', svg: BOX_WRAP(grid3x3Svg([0, 0], [1, 2]), 80) },
			{ id: 'B', text: 'Lingkaran Kiri-Atas • Kotak Tengah', svg: BOX_WRAP(grid3x3Svg([0, 0], [1, 1]), 80) },
			{ id: 'C', text: 'Lingkaran Kanan-Atas • Kotak Tengah', svg: BOX_WRAP(grid3x3Svg([2, 0], [1, 1]), 80) },
			{ id: 'D', text: 'Lingkaran Kiri-Bawah • Kotak Atas', svg: BOX_WRAP(grid3x3Svg([0, 2], [1, 0]), 80) },
			{ id: 'E', text: 'Lingkaran Kiri-Atas • Kotak Atas', svg: BOX_WRAP(grid3x3Svg([0, 0], [1, 0]), 80) },
		],
		correctOptionId: 'B',
		explanationBlocks: {
			mainExplanation:
				'Dua aturan berjalan paralel: (1) Lingkaran hijau berpindah ke sudut luar searah jarum jam: Kiri-Atas → Kanan-Atas → Kanan-Bawah → Kiri-Bawah → kembali ke Kiri-Atas. (2) Kotak hitam bergerak turun satu per satu di kolom tengah (baris 1 → 2 → 3 → kembali baris 1 → baris 2/tengah).',
			distractorNote: 'Opsi A dan E memiliki lingkaran di kiri-atas tetapi posisi kotak hitam di kolom tengah meleset.',
			quickTrick: 'Lacak elemen satu per satu: sudut ke-5 = kiri-atas, kolom tengah ke-5 = baris ke-2 (pusat).',
			referenceLabel: 'TIU Figural HOTS CPNS 2026',
		},
	},
	{
		questionNumber: 32,
		subtest: 'TIU',
		topic: 'TIU Figural — Serial Sektor',
		questionType: 'MCQ_SINGLE',
		difficulty: 'MEDIUM',
		stem: 'Soal 32 (Deret Penambahan Sektor): Tentukan lanjutan Pola 5 dari deret sektor lingkaran berarsir di bawah ini!',
		stemSvg: seriesStem([
			pieSectorsSvg(1),
			pieSectorsSvg(2),
			pieSectorsSvg(3),
			pieSectorsSvg(4),
		]),
		options: [
			{ id: 'A', text: '4 Sektor', svg: BOX_WRAP(pieSectorsSvg(4), 80) },
			{ id: 'B', text: '6 Sektor', svg: BOX_WRAP(pieSectorsSvg(6), 80) },
			{ id: 'C', text: '5 Sektor', svg: BOX_WRAP(pieSectorsSvg(5), 80) },
			{ id: 'D', text: '3 Sektor', svg: BOX_WRAP(pieSectorsSvg(3), 80) },
			{ id: 'E', text: '7 Sektor', svg: BOX_WRAP(pieSectorsSvg(7), 80) },
		],
		correctOptionId: 'C',
		explanationBlocks: {
			mainExplanation:
				'Lingkaran dibagi menjadi 8 juring sama besar. Setiap langkah bertambah 1 juring hitam searah jarum jam dimulai dari jam 12: Pola 1 (1 juring) → Pola 2 (2 juring) → Pola 3 (3 juring) → Pola 4 (4 juring) → Pola 5 harus memiliki 5 juring hitam (hingga pukul 7:30).',
			distractorNote: 'Opsi B melompat ke 6 juring.',
			quickTrick: 'Deret linear jumlah juring +1 per pola → Pola ke-5 = 5 juring.',
			referenceLabel: 'TIU Figural HOTS CPNS 2026',
		},
	},
	{
		questionNumber: 33,
		subtest: 'TIU',
		topic: 'TIU Figural — Serial Sudut & Garis',
		questionType: 'MCQ_SINGLE',
		difficulty: 'HARD',
		stem: 'Soal 33 (Deret Kombinasi Sudut & Garis): Tentukan gambar yang tepat melengkapi Pola 5 pada deretan berikut!',
		stemSvg: seriesStem([
			branchSvg(0, 1),
			branchSvg(1, 2),
			branchSvg(2, 3),
			branchSvg(3, 4),
		]),
		options: [
			{ id: 'A', text: 'Kanan Atas • 5 Garis', svg: BOX_WRAP(branchSvg(1, 5), 80) },
			{ id: 'B', text: 'Kiri Atas • 4 Garis', svg: BOX_WRAP(branchSvg(0, 4), 80) },
			{ id: 'C', text: 'Kiri Bawah • 5 Garis', svg: BOX_WRAP(branchSvg(3, 5), 80) },
			{ id: 'D', text: 'Kanan Bawah • 5 Garis', svg: BOX_WRAP(branchSvg(2, 5), 80) },
			{ id: 'E', text: 'Kiri Atas • 5 Garis', svg: BOX_WRAP(branchSvg(0, 5), 80) },
		],
		correctOptionId: 'E',
		explanationBlocks: {
			mainExplanation:
				'Titik hijau berpindah mengelilingi 4 sudut kotak searah jarum jam: Kiri-Atas → Kanan-Atas → Kanan-Bawah → Kiri-Bawah → kembali ke Kiri-Atas pada Pola 5. Bersamaan dengan itu, garis horizontal di tengah bertambah +1 setiap pola (1 → 2 → 3 → 4 → 5 garis).',
			distractorNote: 'Opsi A, C, dan D memiliki 5 garis yang benar, tetapi posisi titik hijau tidak kembali ke kiri-atas.',
			quickTrick: 'Posisi 4 sudut berulang periodik mod 4 (pola ke-5 = pola ke-1 = kiri atas) + 5 garis → E.',
			referenceLabel: 'TIU Figural HOTS CPNS 2026',
		},
	},
	{
		questionNumber: 34,
		subtest: 'TIU',
		topic: 'TIU Figural — Spasial Jaring Kubus',
		questionType: 'MCQ_SINGLE',
		difficulty: 'HARD',
		stem: 'Soal 34 (Penalaran Spasial Jaring-Jaring Kubus): Jika jaring-jaring di bawah dilipat menjadi kubus tertutup dengan simbol menghadap ke luar, manakah kubus yang MUNGKIN terbentuk?',
		stemSvg: `<div class="flex flex-col items-center gap-1 py-1">
			${BOX_WRAP(`
				<rect x="40" y="6" width="24" height="24" fill="#fff" stroke="#111827" stroke-width="2"/><text x="52" y="23" text-anchor="middle" font-size="14" font-weight="bold">●</text>
				<rect x="16" y="30" width="24" height="24" fill="#fff" stroke="#111827" stroke-width="2"/><text x="28" y="47" text-anchor="middle" font-size="14" font-weight="bold">★</text>
				<rect x="40" y="30" width="24" height="24" fill="#fff" stroke="#111827" stroke-width="2"/><text x="52" y="47" text-anchor="middle" font-size="14" font-weight="bold">▲</text>
				<rect x="64" y="30" width="24" height="24" fill="#fff" stroke="#111827" stroke-width="2"/><text x="76" y="47" text-anchor="middle" font-size="14" font-weight="bold">■</text>
				<rect x="40" y="54" width="24" height="24" fill="#fff" stroke="#111827" stroke-width="2"/><text x="52" y="71" text-anchor="middle" font-size="14" font-weight="bold">+</text>
				<rect x="40" y="78" width="24" height="24" fill="#fff" stroke="#111827" stroke-width="2"/><text x="52" y="95" text-anchor="middle" font-size="14" font-weight="bold">×</text>
			`, 110)}
			<span class="text-[11px] font-semibold text-gray-500">Jaring-Jaring Kubus</span>
		</div>`,
		options: [
			{ id: 'A', text: 'Kubus A (★, ▲, ■)', svg: BOX_WRAP(isoCubeSvg('★', '▲', '■'), 80) },
			{ id: 'B', text: 'Kubus B (●, ▲, +)', svg: BOX_WRAP(isoCubeSvg('●', '▲', '+'), 80) },
			{ id: 'C', text: 'Kubus C (●, ▲, ■)', svg: BOX_WRAP(isoCubeSvg('●', '▲', '■'), 80) },
			{ id: 'D', text: 'Kubus D (▲, ★, ×)', svg: BOX_WRAP(isoCubeSvg('▲', '★', '×'), 80) },
			{ id: 'E', text: 'Kubus E (●, +, ■)', svg: BOX_WRAP(isoCubeSvg('●', '+', '■'), 80) },
		],
		correctOptionId: 'C',
		explanationBlocks: {
			mainExplanation:
				'Pada jaring-jaring tersebut, pasangan sisi yang saling BERHADAPAN (sejajar & terpisah 1 petak lurus) adalah: (1) ★ ↔ ■, (2) ● ↔ +, dan (3) ▲ ↔ ×. Dua sisi yang berhadapan TIDAK PERNAH bisa tampak bersama-sama sebagai sisi bertetangga pada satu kubus. Opsi A memunculkan ★ & ■; Opsi B & E memunculkan ● & +; Opsi D memunculkan ▲ & ×. Hanya Opsi C (●, ▲, ■) yang memadukan tiga sisi dari tiga pasangan berbeda dan memang bertemu di satu titik sudut.',
			distractorNote: 'Cukup eliminasi gambar yang menampakkan pasangan sisi berhadapan.',
			quickTrick: 'Tandai pasangan berhadapan (lompat 1 kotak lurus): ★↔■, ●↔+, ▲↔×. Eliminasi yang memuat pasangan sama!',
			referenceLabel: 'TIU Figural HOTS CPNS 2026',
		},
	},
	{
		questionNumber: 35,
		subtest: 'TIU',
		topic: 'TIU Figural — Pencerminan Spasial',
		questionType: 'MCQ_SINGLE',
		difficulty: 'HARD',
		stem: 'Soal 35 (Pencerminan Terhadap Cermin M): Tentukan bayangan yang tepat apabila figur asimetris di sebelah kiri dicerminkan terhadap garis cermin vertikal M!',
		stemSvg: `<div class="flex items-center justify-center gap-3 py-1">
			${BOX_WRAP(`<rect x="20" y="16" width="8" height="52" fill="#111827"/><polygon points="28,16 62,28 28,40" fill="#059669"/><circle cx="56" cy="58" r="7" fill="#111827"/>`, 84)}
			<div class="h-[88px] border-l-4 border-dashed border-emerald-600 px-1 flex items-center text-xs font-extrabold text-emerald-700">M</div>
			<div class="w-[84px] h-[84px] rounded-lg border-2 border-dashed border-gray-400 flex items-center justify-center text-xl font-bold text-gray-500">?</div>
		</div>`,
		options: [
			{
				id: 'A',
				text: 'Bayangan A',
				svg: BOX_WRAP(`<rect x="56" y="16" width="8" height="52" fill="#111827"/><polygon points="56,16 22,28 56,40" fill="#059669"/><circle cx="28" cy="58" r="7" fill="#111827"/>`, 80),
			},
			{
				id: 'B',
				text: 'Bayangan B',
				svg: BOX_WRAP(`<rect x="56" y="16" width="8" height="52" fill="#111827"/><polygon points="56,44 22,56 56,68" fill="#059669"/><circle cx="28" cy="24" r="7" fill="#111827"/>`, 80),
			},
			{
				id: 'C',
				text: 'Bayangan C',
				svg: BOX_WRAP(`<rect x="20" y="16" width="8" height="52" fill="#111827"/><polygon points="28,16 62,28 28,40" fill="#059669"/><circle cx="56" cy="58" r="7" fill="#111827"/>`, 80),
			},
			{
				id: 'D',
				text: 'Bayangan D',
				svg: BOX_WRAP(`<rect x="20" y="16" width="8" height="52" fill="#111827"/><polygon points="20,16 54,28 20,40" fill="#059669"/><circle cx="56" cy="24" r="7" fill="#111827"/>`, 80),
			},
			{
				id: 'E',
				text: 'Bayangan E',
				svg: BOX_WRAP(`<rect x="56" y="16" width="8" height="52" fill="#111827"/><polygon points="56,16 22,28 56,40" fill="#059669"/><circle cx="28" cy="24" r="7" fill="#111827"/>`, 80),
			},
		],
		correctOptionId: 'A',
		explanationBlocks: {
			mainExplanation:
				'Pada pencerminan terhadap garis vertikal M: elemen yang DEKAT dengan cermin (segitiga hijau menghadap ke kanan + lingkaran hitam di sisi kanan-bawah) harus tetap berada DEKAT dengan cermin di sebelah kanan (sehingga bendera segitiga hijau menghadap ke kiri dan lingkaran hitam tetap di sisi bawah dekat cermin), sementara tiang hitam vertikal pindah ke sisi paling luar kanan. Posisi vertikal (bendera di atas, lingkaran di bawah) tidak berubah.',
			distractorNote:
				'Opsi B membalik atas-bawah; Opsi C identik tanpa pencerminan; Opsi E memindah lingkaran ke atas.',
			quickTrick: 'Yang dekat cermin tetap dekat cermin; atas-bawah tetap (tidak terbalik vertikal).',
			referenceLabel: 'TIU Figural HOTS CPNS 2026',
		},
	},
];
