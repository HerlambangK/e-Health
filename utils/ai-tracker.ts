export interface RawAiDetectionBox {
	kind: 'face' | 'object';
	label: string;
	badgeText: string;
	matched?: boolean;
	confidencePercent: number;
	expression?: string;
	x: number;
	y: number;
	width: number;
	height: number;
	color: string;
	landmarks?: Array<{ x: number; y: number }>;
}

export interface SmoothedAiTrack extends RawAiDetectionBox {
	trackId: string;
	targetX: number;
	targetY: number;
	targetW: number;
	targetH: number;
	lastSeenAt: number;
}

function centerDistance(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) {
	const ax = a.x + a.width / 2;
	const ay = a.y + a.height / 2;
	const bx = b.x + b.width / 2;
	const by = b.y + b.height / 2;
	return Math.hypot(ax - bx, ay - by);
}

/**
 * Updates persistent tracks with Exponential Moving Average (EMA) smoothing
 * and a grace-period hold so transient missed frames never cause bounding-box flicker.
 */
export function updateSmoothTracks(
	existing: SmoothedAiTrack[],
	incoming: RawAiDetectionBox[],
	nowMs = Date.now(),
	options?: { smoothFactor?: number; graceTtlMs?: number; maxMatchDistPx?: number },
): SmoothedAiTrack[] {
	const alpha = options?.smoothFactor ?? 0.35;
	const graceTtlMs = options?.graceTtlMs ?? 650;
	const maxMatchDist = options?.maxMatchDistPx ?? 140;

	const usedExisting = new Set<number>();
	const nextTracks: SmoothedAiTrack[] = [];

	for (let i = 0; i < incoming.length; i++) {
		const det = incoming[i];
		let bestIdx = -1;
		let bestDist = Infinity;

		for (let j = 0; j < existing.length; j++) {
			if (usedExisting.has(j)) continue;
			const ex = existing[j];
			if (ex.kind !== det.kind) continue;
			// Prefer same label or Unknown transitioning to matched face nearby
			const dist = centerDistance(ex, det);
			const sameLabel = ex.label === det.label || det.kind === 'face';
			if (sameLabel && dist < bestDist && dist <= maxMatchDist) {
				bestDist = dist;
				bestIdx = j;
			}
		}

		if (bestIdx >= 0) {
			usedExisting.add(bestIdx);
			const prev = existing[bestIdx];
			nextTracks.push({
				...det,
				trackId: prev.trackId,
				x: prev.x + alpha * (det.x - prev.x),
				y: prev.y + alpha * (det.y - prev.y),
				width: prev.width + alpha * (det.width - prev.width),
				height: prev.height + alpha * (det.height - prev.height),
				targetX: det.x,
				targetY: det.y,
				targetW: det.width,
				targetH: det.height,
				lastSeenAt: nowMs,
			});
		} else {
			nextTracks.push({
				...det,
				trackId: `${det.kind}_${nowMs}_${i}_${Math.random().toString(36).slice(2, 6)}`,
				targetX: det.x,
				targetY: det.y,
				targetW: det.width,
				targetH: det.height,
				lastSeenAt: nowMs,
			});
		}
	}

	// Keep recently seen tracks during grace window to eliminate blink on skipped frame
	for (let j = 0; j < existing.length; j++) {
		if (usedExisting.has(j)) continue;
		const ex = existing[j];
		if (nowMs - ex.lastSeenAt <= graceTtlMs) {
			nextTracks.push(ex);
		}
	}

	return nextTracks;
}

/**
 * Advances rendered box positions slightly toward targets every animation frame (60fps glide).
 */
export function interpolateTracksForFrame(tracks: SmoothedAiTrack[], stepAlpha = 0.25) {
	for (const t of tracks) {
		t.x += stepAlpha * (t.targetX - t.x);
		t.y += stepAlpha * (t.targetY - t.y);
		t.width += stepAlpha * (t.targetW - t.width);
		t.height += stepAlpha * (t.targetH - t.height);
	}
}
