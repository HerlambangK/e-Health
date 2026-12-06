import NetworkAuditLog from '~/server/models/NetworkAuditLog';
import { parsePagination } from '~/server/utils/pagination';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const query = getQuery(event);
		const { page, pageSize, skip } = parsePagination(query);

		const filter: Record<string, any> = {};
		if (query.targetType && query.targetType !== 'all') {
			filter.targetType = query.targetType;
		}
		if (query.status && query.status !== 'all') {
			filter.status = query.status;
		}

		const [items, total] = await Promise.all([
			NetworkAuditLog.find(filter)
				.sort({ createdAt: -1 })
				.skip(skip)
				.limit(pageSize)
				.lean(),
			NetworkAuditLog.countDocuments(filter),
		]);

		return sendSuccess(event, { items }, 200, {
			page,
			pageSize,
			total,
			totalPages: Math.ceil(total / pageSize) || 1,
		});
	} catch (err: any) {
		console.error('[Network Audit Logs Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat audit log',
		);
	}
});
