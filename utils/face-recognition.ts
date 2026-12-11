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

export type FaceHeadDirection = 'depan' | 'kanan' | 'kiri';

export interface FaceDirectionResult {
	direction: FaceHeadDirection;
	yaw: number;
}

/**
 * Estimates whether the face looks straight, or has turned to the user's
 * right/left. The nose offset from the eye midpoint (normalized by eye
 * distance) is scale-invariant, so it works on downscaled detector frames.
 */
export function estimateHeadDirection(
	landmarks?: Array<{ x: number; y: number }>,
	threshold = 0.2,
): FaceDirectionResult {
	const straight: FaceDirectionResult = { direction: 'depan', yaw: 0 };
	if (!landmarks || landmarks.length < 48) return straight;

	const average = (start: number, end: number) => {
		let x = 0;
		let y = 0;
		let count = 0;
		for (let i = start; i <= end; i++) {
			const point = landmarks[i];
			if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
			x += point.x;
			y += point.y;
			count += 1;
		}
		return count > 0 ? { x: x / count, y: y / count } : null;
	};

	const leftEye = average(36, 41);
	const rightEye = average(42, 47);
	const nose = landmarks[30];
	if (!leftEye || !rightEye || !nose) return straight;

	const eyeDistance = Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y) || 1;
	const eyeMidX = (leftEye.x + rightEye.x) / 2;
	const yaw = (nose.x - eyeMidX) / eyeDistance;

	// In the raw (non-mirrored) camera image, the nose moves to the image
	// left when the user turns to their right, and vice versa.
	if (yaw > threshold) return { direction: 'kiri', yaw };
	if (yaw < -threshold) return { direction: 'kanan', yaw };
	return { direction: 'depan', yaw };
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

export interface TrainedObjectRecord {
	id?: string;
	_id?: string;
	label: string;
	categoryTag?: string;
	cocoClassHint?: string;
	embeddings: number[][];
}

export interface ObjectMatchResult {
	matched: boolean;
	label: string;
	categoryTag?: string;
	similarity: number;
	confidencePercent: number;
}

export function isValidObjectEmbedding(vec: unknown): vec is number[] {
	return (
		Array.isArray(vec) &&
		vec.length === 64 &&
		vec.every((n) => typeof n === 'number' && Number.isFinite(n))
	);
}

export function cosineSimilarity(a: number[], b: number[]): number {
	if (a.length !== b.length || a.length === 0) return 0;
	let dot = 0;
	let normA = 0;
	let normB = 0;
	for (let i = 0; i < a.length; i++) {
		dot += a[i] * b[i];
		normA += a[i] * a[i];
		normB += b[i] * b[i];
	}
	const denom = Math.sqrt(normA) * Math.sqrt(normB);
	return denom > 0 ? dot / denom : 0;
}

/**
 * Matches a 64-D visual crop descriptor against trained custom object profiles.
 */
export function findBestObjectMatch(
	probe: number[],
	cocoClass: string,
	profiles: TrainedObjectRecord[],
	threshold = 0.78,
): ObjectMatchResult {
	if (!isValidObjectEmbedding(probe) || !profiles.length) {
		return {
			matched: false,
			label: '',
			similarity: 0,
			confidencePercent: 0,
		};
	}

	const normalizedClass = String(cocoClass || '').trim().toLowerCase();
	let bestScore = -1;
	let bestProfile: TrainedObjectRecord | null = null;

	for (const prof of profiles) {
		const hint = String(prof.cocoClassHint || '').trim().toLowerCase();
		const classBonus = hint && normalizedClass && hint === normalizedClass ? 0.06 : 0;
		for (const sample of prof.embeddings || []) {
			if (!isValidObjectEmbedding(sample)) continue;
			const sim = Math.min(1, cosineSimilarity(probe, sample) + classBonus);
			if (sim > bestScore) {
				bestScore = sim;
				bestProfile = prof;
			}
		}
	}

	if (!bestProfile || bestScore < threshold) {
		return {
			matched: false,
			label: '',
			similarity: bestScore > 0 ? Number(bestScore.toFixed(3)) : 0,
			confidencePercent: 0,
		};
	}

	return {
		matched: true,
		label: bestProfile.label,
		categoryTag: bestProfile.categoryTag,
		similarity: Number(bestScore.toFixed(3)),
		confidencePercent: Math.max(50, Math.min(99, Math.round(bestScore * 100))),
	};
}

/**
 * Refines a face detector bounding box using 68 facial landmarks so targeting
 * stays tightly locked onto the actual face (jawline + brow/forehead) rather than neck/background.
 */
export function tightenFaceBoundingBox(
	rawBox: { x: number; y: number; width: number; height: number },
	landmarks?: Array<{ x: number; y: number }>,
): { x: number; y: number; width: number; height: number } {
	if (!landmarks || landmarks.length < 27) {
		// Gentle, symmetric anatomical trim if landmarks weren't supplied
		const insetX = rawBox.width * 0.06;
		const insetY = rawBox.height * 0.05;
		return {
			x: rawBox.x + insetX,
			y: rawBox.y + insetY,
			width: Math.max(12, rawBox.width - insetX * 2),
			height: Math.max(12, rawBox.height - insetY * 2),
		};
	}

	// Jawline: 0..16, Eyebrows: 17..26
	let minX = Infinity;
	let maxX = -Infinity;
	let browMinY = Infinity;
	let chinMaxY = -Infinity;

	for (let i = 0; i < Math.min(landmarks.length, 27); i++) {
		const pt = landmarks[i];
		if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
		if (pt.x < minX) minX = pt.x;
		if (pt.x > maxX) maxX = pt.x;
		if (i >= 17 && pt.y < browMinY) browMinY = pt.y;
		if (i <= 16 && pt.y > chinMaxY) chinMaxY = pt.y;
	}

	if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(browMinY) || !Number.isFinite(chinMaxY)) {
		return rawBox;
	}

	const faceSpanY = Math.max(16, chinMaxY - browMinY);
	const faceSpanX = Math.max(16, maxX - minX);
	const padX = faceSpanX * 0.08;
	// Symmetric vertical padding keeps the box visually centered on the face
	// (forehead and chin get the same breathing room).
	const padY = faceSpanY * 0.16;

	const x = minX - padX;
	const y = browMinY - padY;
	const width = faceSpanX + padX * 2;
	const height = faceSpanY + padY * 2;

	return {
		x: Math.max(0, x),
		y: Math.max(0, y),
		width: Math.max(16, width),
		height: Math.max(16, height),
	};
}

/**
 * Computes a normalized 64-D (4x4 spatial cells x [R, G, B, local contrast])
 * visual signature from an RGBA pixel buffer of a cropped object region.
 */
export function computeObjectGridEmbeddingFromRgba(
	rgba: Uint8ClampedArray | number[],
	width: number,
	height: number,
): number[] {
	const grid = 4;
	const dims = grid * grid * 4;
	const sums = new Array<number>(dims).fill(0);
	const counts = new Array<number>(grid * grid).fill(0);

	if (width <= 0 || height <= 0 || rgba.length < width * height * 4) {
		return sums;
	}

	for (let y = 0; y < height; y++) {
		const gy = Math.min(grid - 1, Math.floor((y / height) * grid));
		for (let x = 0; x < width; x++) {
			const gx = Math.min(grid - 1, Math.floor((x / width) * grid));
			const idx = (y * width + x) * 4;
			const r = rgba[idx] / 255;
			const g = rgba[idx + 1] / 255;
			const b = rgba[idx + 2] / 255;
			const luma = 0.299 * r + 0.587 * g + 0.114 * b;
			// Local horizontal+vertical gradient approximation inside cell
			const rightIdx = (y * width + Math.min(width - 1, x + 1)) * 4;
			const r2 = rgba[rightIdx] / 255;
			const g2 = rgba[rightIdx + 1] / 255;
			const b2 = rgba[rightIdx + 2] / 255;
			const luma2 = 0.299 * r2 + 0.587 * g2 + 0.114 * b2;
			const edge = Math.abs(luma - luma2);

			const cellIdx = gy * grid + gx;
			const base = cellIdx * 4;
			sums[base] += r;
			sums[base + 1] += g;
			sums[base + 2] += b;
			sums[base + 3] += edge;
			counts[cellIdx] += 1;
		}
	}

	const vec = new Array<number>(dims).fill(0);
	let normSq = 0;
	for (let c = 0; c < grid * grid; c++) {
		const n = counts[c] || 1;
		const base = c * 4;
		for (let k = 0; k < 4; k++) {
			const val = sums[base + k] / n;
			vec[base + k] = val;
			normSq += val * val;
		}
	}

	const norm = Math.sqrt(normSq) || 1;
	return vec.map((v) => Number((v / norm).toFixed(5)));
}

