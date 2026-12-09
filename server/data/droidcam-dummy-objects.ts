import AiModelSetting from '~/server/models/AiModelSetting';
import ObjectProfile from '~/server/models/ObjectProfile';
import { computeObjectGridEmbeddingFromRgba } from '~/utils/face-recognition';

interface DummyObjectBlueprint {
	label: string;
	categoryTag: string;
	cocoClassHint: string;
	primaryRgb: [number, number, number];
	accentRgb: [number, number, number];
	svgInner: string;
}

function makeThumbnailDataUrl(bgHex: string, innerSvg: string): string {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">
		<rect width="96" height="96" rx="16" fill="${bgHex}" />
		${innerSvg}
	</svg>`;
	return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
}

function synthesizeRgbaEmbedding(
	primary: [number, number, number],
	accent: [number, number, number],
	variantBias = 0,
): number[] {
	const size = 16;
	const rgba = new Uint8ClampedArray(size * size * 4);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const idx = (y * size + x) * 4;
			const isCenter = x >= 4 && x <= 11 && y >= 3 && y <= 12;
			const base = isCenter ? primary : accent;
			const grad = ((x + y + variantBias * 2) % 5) * 4;
			rgba[idx] = Math.min(255, Math.max(0, base[0] + grad));
			rgba[idx + 1] = Math.min(255, Math.max(0, base[1] + grad));
			rgba[idx + 2] = Math.min(255, Math.max(0, base[2] + grad));
			rgba[idx + 3] = 255;
		}
	}
	return computeObjectGridEmbeddingFromRgba(rgba, size, size);
}

const BLUEPRINTS: DummyObjectBlueprint[] = [
	{
		label: 'Botol Medis / Tumbler Poli',
		categoryTag: 'Peralatan & Medis',
		cocoClassHint: 'bottle',
		primaryRgb: [14, 165, 233],
		accentRgb: [224, 242, 254],
		svgInner: `<rect x="38" y="16" width="20" height="10" rx="3" fill="#0369a1"/>
			<rect x="31" y="26" width="34" height="52" rx="9" fill="#0ea5e9" stroke="#0c4a6e" stroke-width="2.5"/>
			<rect x="36" y="42" width="24" height="18" rx="3" fill="#ffffff" opacity="0.9"/>
			<path d="M48 45v12M42 51h12" stroke="#0284c7" stroke-width="3" stroke-linecap="round"/>`,
	},
	{
		label: 'Smartphone / HP Petugas',
		categoryTag: 'Elektronik & Komunikasi',
		cocoClassHint: 'cell phone',
		primaryRgb: [30, 41, 59],
		accentRgb: [16, 185, 129],
		svgInner: `<rect x="29" y="14" width="38" height="68" rx="7" fill="#0f172a" stroke="#334155" stroke-width="2.5"/>
			<rect x="34" y="22" width="28" height="48" rx="3" fill="#10b981" opacity="0.25"/>
			<circle cx="48" cy="75" r="2.5" fill="#94a3b8"/>
			<rect x="42" y="17" width="12" height="2" rx="1" fill="#64748b"/>`,
	},
	{
		label: 'Laptop Unit Kerja',
		categoryTag: 'Perangkat Komputer',
		cocoClassHint: 'laptop',
		primaryRgb: [71, 85, 105],
		accentRgb: [56, 189, 248],
		svgInner: `<rect x="20" y="22" width="56" height="36" rx="4" fill="#1e293b" stroke="#475569" stroke-width="2.5"/>
			<rect x="25" y="27" width="46" height="26" rx="2" fill="#38bdf8" opacity="0.3"/>
			<path d="M12 62h72l-6 10H18l-6-10Z" fill="#64748b" stroke="#334155" stroke-width="2"/>`,
	},
	{
		label: 'Gelas / Cangkir Meja',
		categoryTag: 'Perlengkapan Ruangan',
		cocoClassHint: 'cup',
		primaryRgb: [245, 158, 11],
		accentRgb: [254, 243, 199],
		svgInner: `<path d="M26 32h34v28a14 14 0 0 1-14 14H40a14 14 0 0 1-14-14V32Z" fill="#f59e0b" stroke="#78350f" stroke-width="2.5"/>
			<path d="M60 37h7a7 7 0 0 1 0 14h-7" fill="none" stroke="#78350f" stroke-width="3.5"/>
			<path d="M36 22c0-4 4-4 4-8M48 22c0-4 4-4 4-8" fill="none" stroke="#b45309" stroke-width="2" stroke-linecap="round"/>`,
	},
	{
		label: 'Buku Rekam & Catatan',
		categoryTag: 'Dokumen & ATK',
		cocoClassHint: 'book',
		primaryRgb: [16, 185, 129],
		accentRgb: [209, 250, 229],
		svgInner: `<rect x="24" y="18" width="48" height="60" rx="5" fill="#059669" stroke="#064e3b" stroke-width="2.5"/>
			<rect x="24" y="18" width="10" height="60" rx="2" fill="#047857"/>
			<rect x="40" y="30" width="24" height="14" rx="2" fill="#ecfdf5"/>
			<line x1="40" y1="54" x2="64" y2="54" stroke="#a7f3d0" stroke-width="2.5" stroke-linecap="round"/>
			<line x1="40" y1="62" x2="58" y2="62" stroke="#a7f3d0" stroke-width="2.5" stroke-linecap="round"/>`,
	},
	{
		label: 'Tas Peralatan / Ransel',
		categoryTag: 'Inventaris Lapangan',
		cocoClassHint: 'backpack',
		primaryRgb: [139, 92, 246],
		accentRgb: [237, 233, 254],
		svgInner: `<path d="M38 22a10 10 0 0 1 20 0" fill="none" stroke="#4c1d95" stroke-width="3.5"/>
			<rect x="24" y="24" width="48" height="54" rx="14" fill="#8b5cf6" stroke="#4c1d95" stroke-width="2.5"/>
			<rect x="31" y="48" width="34" height="22" rx="6" fill="#ddd6fe" stroke="#5b21b6" stroke-width="2"/>
			<line x1="36" y1="54" x2="60" y2="54" stroke="#6d28d9" stroke-width="2.5" stroke-linecap="round"/>`,
	},
];

export const DUMMY_OBJECT_PRESETS = BLUEPRINTS.map((bp) => {
	const bgHex = `rgb(${bp.accentRgb.join(',')})`;
	return {
		label: bp.label,
		categoryTag: bp.categoryTag,
		cocoClassHint: bp.cocoClassHint,
		embeddings: [
			synthesizeRgbaEmbedding(bp.primaryRgb, bp.accentRgb, 0),
			synthesizeRgbaEmbedding(bp.primaryRgb, bp.accentRgb, 1),
		],
		sampleCount: 2,
		thumbnailDataUrl: makeThumbnailDataUrl(bgHex, bp.svgInner),
	};
});

export async function ensureDummyObjectsSeeded(force = false): Promise<number> {
	const existingCount = await ObjectProfile.countDocuments();
	if (!force && existingCount > 0) {
		return existingCount;
	}

	if (!force) {
		const setting = await AiModelSetting.findOne({ key: 'default' }).lean();
		if ((setting as any)?.dummyObjectsSeeded) {
			return existingCount;
		}
	}

	let upserted = 0;
	for (const preset of DUMMY_OBJECT_PRESETS) {
		await ObjectProfile.findOneAndUpdate(
			{ label: preset.label },
			{ $set: preset },
			{ upsert: true, new: true, setDefaultsOnInsert: true },
		);
		upserted++;
	}

	await AiModelSetting.findOneAndUpdate(
		{ key: 'default' },
		{ $set: { dummyObjectsSeeded: true } },
		{ upsert: true },
	);

	return upserted;
}
