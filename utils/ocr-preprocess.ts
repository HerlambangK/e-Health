export interface OcrLineInput {
	text: string;
	confidence: number;
	bbox: {
		x0: number;
		y0: number;
		x1: number;
		y1: number;
	};
}

export interface DetectedTextSummary {
	text: string;
	confidence: number;
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * Enhances an RGBA buffer in-place with grayscale luminance conversion,
 * percentile contrast stretching, and crisp stroke contrast boost for LSTM OCR.
 */
export function enhanceRgbaForOcr(
	rgba: Uint8ClampedArray,
	width: number,
	height: number,
): void {
	const totalPixels = width * height;
	if (totalPixels <= 0 || rgba.length < totalPixels * 4) return;

	const lumas = new Uint8Array(totalPixels);
	let minL = 255;
	let maxL = 0;

	for (let i = 0; i < totalPixels; i++) {
		const idx = i * 4;
		const l = Math.round(0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]);
		lumas[i] = l;
		if (l < minL) minL = l;
		if (l > maxL) maxL = l;
	}

	const span = Math.max(24, maxL - minL);
	const contrast = 1.55;

	for (let i = 0; i < totalPixels; i++) {
		const stretched = ((lumas[i] - minL) / span) * 255;
		const boosted = Math.max(0, Math.min(255, Math.round((stretched - 128) * contrast + 128)));
		const idx = i * 4;
		rgba[idx] = boosted;
		rgba[idx + 1] = boosted;
		rgba[idx + 2] = boosted;
		rgba[idx + 3] = 255;
	}
}

/**
 * Cleans recognized OCR text, removes stray non-alphanumeric artifact lines,
 * enforces minimum confidence, and rescales bbox back to native video pixels.
 */
export function filterHighAccuracyOcrLines(
	lines: OcrLineInput[],
	options?: {
		minConfidence?: number;
		scaleX?: number;
		scaleY?: number;
	},
): DetectedTextSummary[] {
	const minConf = options?.minConfidence ?? 58;
	const scaleX = options?.scaleX ?? 1;
	const scaleY = options?.scaleY ?? 1;
	const out: DetectedTextSummary[] = [];

	for (const line of lines || []) {
		const conf = Math.round(Number(line.confidence) || 0);
		if (conf < minConf) continue;

		const cleaned = String(line.text || '')
			.replace(/\s+/g, ' ')
			.trim();
		// Must contain at least 2 alphanumeric chars so punctuation noise is dropped
		const alnumCount = (cleaned.match(/[A-Za-z0-9]/g) || []).length;
		if (alnumCount < 2) continue;

		const x0 = Math.max(0, Number(line.bbox?.x0) || 0) * scaleX;
		const y0 = Math.max(0, Number(line.bbox?.y0) || 0) * scaleY;
		const x1 = Math.max(x0 + 8, (Number(line.bbox?.x1) || 0) * scaleX);
		const y1 = Math.max(y0 + 8, (Number(line.bbox?.y1) || 0) * scaleY);

		out.push({
			text: cleaned,
			confidence: Math.min(100, conf),
			x: x0,
			y: y0,
			width: x1 - x0,
			height: y1 - y0,
		});
	}

	return out;
}

/**
 * Stabilizes recognized full-text lines across consecutive OCR frames so brief
 * single-frame drops don't erase stable readable text immediately.
 */
export function stabilizeOcrLines(
	previousStable: DetectedTextSummary[],
	latest: DetectedTextSummary[],
	emptyMissCount: number,
	maxHoldMisses = 2,
): DetectedTextSummary[] {
	if (latest.length > 0) return latest;
	if (emptyMissCount <= maxHoldMisses && previousStable.length > 0) {
		return previousStable;
	}
	return [];
}
