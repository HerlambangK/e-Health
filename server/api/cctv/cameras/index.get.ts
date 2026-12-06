import CctvCamera from '~/server/models/CctvCamera';
import { parsePagination } from '~/server/utils/pagination';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const query = getQuery(event);
		const { page, pageSize, skip } = parsePagination(query);

		const filter: Record<string, any> = {};
		const search = (query.search as string)?.trim();
		const status = (query.status as string)?.trim();
		const monitoringOnly = query.monitoringOnly === 'true';

		if (monitoringOnly) {
			filter.monitoringEnabled = true;
		}
		if (status && status !== 'all') {
			filter.status = status;
		}
		if (search) {
			const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
			filter.$or = [
				{ cameraName: regex },
				{ ipAddress: regex },
				{ manufacturer: regex },
				{ modelName: regex },
				{ location: regex },
			];
		}

		// Encrypted credentials are select: false on schema, explicitly excluded for safety
		const [cameras, total] = await Promise.all([
			CctvCamera.find(filter)
				.sort({ monitoringEnabled: -1, status: 1, cameraName: 1 })
				.skip(skip)
				.limit(pageSize)
				.lean(),
			CctvCamera.countDocuments(filter),
		]);

		return sendSuccess(event, { items: cameras }, 200, {
			page,
			pageSize,
			total,
			totalPages: Math.ceil(total / pageSize) || 1,
		});
	} catch (err: any) {
		console.error('[CCTV Cameras List Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat daftar kamera CCTV',
		);
	}
});
