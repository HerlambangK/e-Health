import NetworkDevice from '~/server/models/NetworkDevice';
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
		const deviceType = (query.deviceType as string)?.trim();
		const vendor = (query.vendor as string)?.trim();
		const subnet = (query.subnet as string)?.trim();

		if (search) {
			const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
			filter.$or = [
				{ ipAddress: regex },
				{ macAddress: regex },
				{ hostname: regex },
				{ vendor: regex },
			];
		}

		if (status && status !== 'all') filter.status = status;
		if (deviceType && deviceType !== 'all') filter.deviceType = deviceType;
		if (vendor && vendor !== 'all') filter.vendor = new RegExp(vendor, 'i');
		if (subnet && subnet !== 'all') filter.subnet = subnet;

		const [devices, total, distinctVendors] = await Promise.all([
			NetworkDevice.find(filter)
				.sort({ status: 1, cctvScore: -1, lastSeen: -1 })
				.skip(skip)
				.limit(pageSize)
				.lean(),
			NetworkDevice.countDocuments(filter),
			NetworkDevice.distinct('vendor'),
		]);

		// Batch check which IPs are already added to CCTV Monitoring to avoid N+1 queries
		const ips = devices.map((d) => d.ipAddress);
		const cameras = await CctvCamera.find({ ipAddress: { $in: ips } })
			.select('_id ipAddress cameraName monitoringEnabled status')
			.lean();
		const cameraByIp = new Map(cameras.map((c) => [c.ipAddress, c]));

		const items = devices.map((d) => ({
			...d,
			registeredCamera: cameraByIp.get(d.ipAddress) || null,
		}));

		return sendSuccess(event, { items, vendors: distinctVendors }, 200, {
			page,
			pageSize,
			total,
			totalPages: Math.ceil(total / pageSize) || 1,
		});
	} catch (err: any) {
		console.error('[Network Devices GET Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal memuat daftar perangkat jaringan',
		);
	}
});
