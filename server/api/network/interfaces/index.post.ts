import NetworkInterface from '~/server/models/NetworkInterface';
import { parseSafeLanCidr } from '~/server/utils/network-security';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const body = await readBody(event);
		const { name, subnet, ipAddress, description, isApproved } = body || {};

		if (!subnet) {
			return sendApiError(event, 400, 'bad_request', 'Subnet CIDR wajib diisi');
		}

		let parsed;
		try {
			parsed = parseSafeLanCidr(subnet);
		} catch (validationErr: any) {
			await recordNetworkAudit({
				action: 'subnet_create',
				event,
				targetType: 'subnet',
				summary: `Penambahan subnet ditolak: ${subnet} (${validationErr.message})`,
				status: 'denied',
			});
			return sendApiError(event, 400, 'invalid_subnet', validationErr.message);
		}

		const existing = await NetworkInterface.findOne({ subnet: parsed.cidr }).lean();
		if (existing) {
			return sendApiError(
				event,
				409,
				'conflict',
				`Subnet ${parsed.cidr} sudah terdaftar`,
			);
		}

		const doc = await NetworkInterface.create({
			name: (name || `Segmen LAN ${parsed.cidr}`).trim(),
			ipAddress: (ipAddress || parsed.networkIp).trim(),
			subnet: parsed.cidr,
			status: 'active',
			isApproved: Boolean(isApproved ?? true),
			isSystemDetected: false,
			description: description?.trim() || '',
			createdBy: event.context.user?._id || event.context.user?.id,
		});

		await recordNetworkAudit({
			action: 'subnet_create',
			event,
			targetType: 'subnet',
			targetId: String(doc._id),
			summary: `Menambahkan subnet ${doc.subnet} (approved: ${doc.isApproved})`,
			status: 'success',
		});

		return sendSuccess(event, doc, 201);
	} catch (err: any) {
		console.error('[Network Interface Create Error]:', err);
		return sendApiError(
			event,
			500,
			'server_error',
			err?.message || 'Gagal menyimpan subnet',
		);
	}
});
