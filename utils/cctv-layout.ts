export type WallGridMode = 'auto' | 1 | 2 | 4 | 9 | 16;

/**
 * Resolves the effective camera grid capacity based on manual layout selection
 * or auto-adaptive count (1, 2, 2x2, 3x3, 4x4).
 */
export function resolveAdaptiveGridCount(
	mode: WallGridMode | number | string,
	totalCameras: number,
): 1 | 2 | 4 | 9 | 16 {
	if (mode !== 'auto') {
		const numeric = Number(mode);
		if (numeric === 1 || numeric === 2 || numeric === 4 || numeric === 9 || numeric === 16) {
			return numeric;
		}
	}

	if (totalCameras <= 1) return 1;
	if (totalCameras === 2) return 2;
	if (totalCameras <= 4) return 4;
	if (totalCameras <= 9) return 9;
	return 16;
}

/**
 * Maps effective grid capacity to responsive Tailwind CSS grid classes.
 */
export function resolveGridLayoutClasses(
	count: 1 | 2 | 4 | 9 | 16,
	compact = false,
): string {
	switch (count) {
		case 1:
			return compact
				? 'grid-cols-1 [&>div]:min-h-[480px]'
				: 'grid-cols-1 [&>div]:min-h-[540px]';
		case 2:
			return compact
				? 'grid-cols-1 lg:grid-cols-2 [&>div]:min-h-[340px]'
				: 'grid-cols-1 lg:grid-cols-2 [&>div]:min-h-[380px]';
		case 4:
			return compact
				? 'grid-cols-1 md:grid-cols-2 [&>div]:min-h-[280px]'
				: 'grid-cols-1 md:grid-cols-2 [&>div]:min-h-[300px]';
		case 9:
			return compact
				? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3 [&>div]:min-h-[220px]'
				: 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3 [&>div]:min-h-[240px]';
		case 16:
			return compact
				? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 [&>div]:min-h-[190px]'
				: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 [&>div]:min-h-[200px]';
		default:
			return 'grid-cols-1 md:grid-cols-2';
	}
}

/**
 * Slices camera list according to active wall page and grid capacity.
 */
export function paginateWallCameras<T>(
	items: T[],
	page: number,
	pageSize: number,
): T[] {
	const safeSize = Math.max(1, pageSize);
	const totalPages = Math.max(1, Math.ceil(items.length / safeSize));
	const safePage = Math.min(Math.max(1, page), totalPages);
	const start = (safePage - 1) * safeSize;
	return items.slice(start, start + safeSize);
}
