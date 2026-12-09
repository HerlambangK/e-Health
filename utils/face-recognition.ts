export interface TrainedFaceRecord {
	id?: string;
	label: string;
	roleTag?: string;
	descriptors: number[][];
}

export interface FaceMatchResult {
	matched: boolean;
	label: string;
	roleTag?: string;
	distance: number;
	confidencePercent: number;
}

export function isValidFaceDescriptor(vec: unknown): vec is number[] {
	return (
		Array.isArray(vec) &&
		vec.length === 128 &&
		vec.every((n) => typeof n === 'number' && Number.isFinite(n))
	);
}

export function euclideanDistance(a: number[], b: number[]): number {
	if (a.length !== b.length || a.length === 0) return Infinity;
	let sum = 0;
	for (let i = 0; i < a.length; i++) {
		const diff = a[i] - b[i];
		sum += diff * diff;
	}
	return Math.sqrt(sum);
}

/**
 * Matches a live 128-D face descriptor against trained face profiles.
 * Uses Euclidean distance with configurable threshold (default 0.52).
 */
export function findBestFaceMatch(
	probe: number[],
	profiles: TrainedFaceRecord[],
	threshold = 0.52,
): FaceMatchResult {
	if (!isValidFaceDescriptor(probe) || !profiles.length) {
		return {
			matched: false,
			label: 'Unknown',
			distance: 1,
			confidencePercent: 0,
		};
	}

	let bestDistance = Infinity;
	let bestProfile: TrainedFaceRecord | null = null;

	for (const prof of profiles) {
		for (const sample of prof.descriptors || []) {
			const dist = euclideanDistance(probe, sample);
			if (dist < bestDistance) {
				bestDistance = dist;
				bestProfile = prof;
			}
		}
	}

	if (!bestProfile || bestDistance > threshold) {
		return {
			matched: false,
			label: 'Unknown',
			distance: Number.isFinite(bestDistance) ? Number(bestDistance.toFixed(3)) : 1,
			confidencePercent: 0,
		};
	}

	// Convert distance (0..threshold) to intuitive confidence (50%..99%)
	const rawScore = Math.max(0, Math.min(99, Math.round((1 - bestDistance) * 100)));
	return {
		matched: true,
		label: bestProfile.label,
		roleTag: bestProfile.roleTag,
		distance: Number(bestDistance.toFixed(3)),
		confidencePercent: rawScore,
	};
}

const OBJECT_LABEL_ID: Record<string, string> = {
	person: 'Orang',
	'cell phone': 'HP / Ponsel',
	laptop: 'Laptop',
	keyboard: 'Keyboard',
	mouse: 'Mouse',
	tv: 'Monitor / TV',
	bottle: 'Botol',
	cup: 'Gelas / Cangkir',
	chair: 'Kursi',
	book: 'Buku',
	backpack: 'Tas Ransel',
	handbag: 'Tas Tangan',
	scissors: 'Gunting',
	clock: 'Jam',
	remote: 'Remote',
	'dining table': 'Meja',
	bed: 'Tempat Tidur',
	car: 'Mobil',
	motorcycle: 'Motor',
	bicycle: 'Sepeda',
	cat: 'Kucing',
	dog: 'Anjing',
	glasses: 'Kacamata',
};

export function formatDetectedObjectLabel(rawClass: string): string {
	const key = String(rawClass || '').toLowerCase();
	const idLabel = OBJECT_LABEL_ID[key];
	return idLabel ? `${idLabel} (${rawClass})` : rawClass;
}

