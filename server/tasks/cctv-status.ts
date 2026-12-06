import { refreshAllCctvStatuses } from '~/server/services/network/device-status-monitor.service';

export default defineTask({
	meta: {
		name: 'cctv-status',
		description: 'Periodic online/offline status check for monitored CCTV cameras',
	},
	async run() {
		try {
			const results = await refreshAllCctvStatuses();
			return {
				result: `Checked ${results.length} monitored CCTV cameras`,
			};
		} catch (err: any) {
			return {
				result: `CCTV status check notice: ${err?.message || 'error'}`,
			};
		}
	},
});
