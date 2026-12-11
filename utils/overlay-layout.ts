export interface OverlayRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * Returns the visible content rectangle for a video rendered with
 * `object-fit: contain` inside a container. Keeps AI boxes aligned even when
 * the camera aspect ratio differs from the preview (letterboxing).
 */
export function computeContainRect(
	containerWidth: number,
	containerHeight: number,
	contentWidth: number,
	contentHeight: number,
): OverlayRect {
	if (
		containerWidth <= 0 ||
		containerHeight <= 0 ||
		contentWidth <= 0 ||
		contentHeight <= 0
	) {
		return { x: 0, y: 0, width: 0, height: 0 };
	}

	const containerAspect = containerWidth / containerHeight;
	const contentAspect = contentWidth / contentHeight;

	if (contentAspect > containerAspect) {
		const height = containerWidth / contentAspect;
		return {
			x: 0,
			y: (containerHeight - height) / 2,
			width: containerWidth,
			height,
		};
	}

	const width = containerHeight * contentAspect;
	return {
		x: (containerWidth - width) / 2,
		y: 0,
		width,
		height: containerHeight,
	};
}
