import crypto from 'node:crypto';
import NetworkAgent from '~/server/models/NetworkAgent';
import {
	hashAgentToken,
	parseSafeLanCidr,
} from '~/server/utils/network-security';
import { recordNetworkAudit } from '~/server/services/network/audit.service';
import { sendSuccess, sendApiError } from '~/server/utils/response';

export default defineEventHandler(async (event) => {
	try {
		const body = await readBody(event);
		const { name, approvedSubnets } = body || {};

		if (!name || typeof name !== 'string') {
			return sendApiError(event, 400, 'bad_request', 'Nama agent wajib diisi');
		}

		const normalizedSubnets: string[] = [];
		if (Array.isArray(approvedSubnets)) {
			for (const s of approvedSubnets) {
				if (typeof s === 'string' && s.trim()) {
					normalizedSubnets.push(parseSafeLanCidr(s.trim()).cidr);
				}
			}
		}

		const agentId = `agent_${crypto.randomBytes(6).toString('hex')}`;
		const plainToken = `ehnet_${crypto.randomBytes(24).toString('hex')}`;
		const tokenHash = hashAgentToken(plainToken);
		const tokenPrefix = plainToken.slice(0, 12);

		const agent = await NetworkAgent.create({
			name: name.trim(),
			agentId,
			tokenHash,
			tokenPrefix,
			approvedSubnets: normalizedSubnets,
			status: 'offline',
			isActive: true,
			createdBy: event.context.user?._id || event.context.user?.id,
		});

		await recordNetworkAudit({
			action: 'agent_create',
			event,
			targetType: 'agent',
			targetId: agentId,
			summary: `Mendaftarkan LAN Network Scanner Agent "${agent.name}" (${agentId})`,
			status: 'success',
		});

		// Return plain token ONCE upon creation (never stored in DB or returned again)
		return sendSuccess(
			event,
			{
				agent: {
					_id: agent._id,
					name: agent.name,
					agentId: agent.agentId,
					tokenPrefix: agent.tokenPrefix,
					approvedSubnets: agent.approvedSubnets,
					status: agent.status,
				},
				oneTimeToken: plainToken,
			},
			201,
		);
	} catch (err: any) {
		return sendApiError(
			event,
			400,
			'bad_request',
			err?.message || 'Gagal membuat LAN Agent',
		);
	}
});
