import NetworkAuditLog from '~/server/models/NetworkAuditLog';
import { redactSensitiveFields } from '~/server/utils/network-security';

export interface RecordAuditParams {
	action: string;
	event?: any;
	actor?: {
		id?: string;
		_id?: string;
		email?: string;
		role?: string;
	};
	targetType: 'subnet' | 'scan' | 'device' | 'camera' | 'agent';
	targetId?: string;
	targetIp?: string;
	summary: string;
	status?: 'success' | 'denied' | 'failed';
	metadata?: Record<string, any>;
}

export async function recordNetworkAudit(params: RecordAuditParams) {
	try {
		const user = params.actor || params.event?.context?.user;
		let clientIp = '';
		if (params.event?.node?.req) {
			const fwd = params.event.node.req.headers['x-forwarded-for'];
			clientIp =
				(typeof fwd === 'string' ? fwd.split(',')[0].trim() : '') ||
				params.event.node.req.socket?.remoteAddress ||
				'';
		}

		await NetworkAuditLog.create({
			action: params.action,
			actorId: user?._id || user?.id || undefined,
			actorEmail: user?.email || undefined,
			actorRole: user?.role || undefined,
			targetType: params.targetType,
			targetId: params.targetId,
			targetIp: params.targetIp,
			summary: params.summary,
			status: params.status || 'success',
			clientIp,
			metadata: params.metadata ? redactSensitiveFields(params.metadata) : {},
		});
	} catch (err) {
		console.error('[NetworkAuditLog] Failed to record audit log:', err);
	}
}
