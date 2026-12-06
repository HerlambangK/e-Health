<template>
	<span
		class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border"
		:class="badgeConfig.classes"
	>
		<span
			class="w-2 h-2 rounded-full"
			:class="[badgeConfig.dot, status === 'connecting' ? 'animate-ping' : '']"
		></span>
		{{ badgeConfig.label }}
	</span>
</template>

<script setup lang="ts">
	interface Props {
		status?: 'online' | 'offline' | 'connecting' | 'unknown' | string;
	}

	const props = withDefaults(defineProps<Props>(), {
		status: 'unknown',
	});

	const badgeConfig = computed(() => {
		switch (props.status) {
			case 'online':
				return {
					label: 'Online',
					dot: 'bg-emerald-500',
					classes:
						'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
				};
			case 'offline':
				return {
					label: 'Offline',
					dot: 'bg-rose-500',
					classes:
						'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
				};
			case 'connecting':
				return {
					label: 'Connecting',
					dot: 'bg-amber-500',
					classes:
						'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
				};
			default:
				return {
					label: 'Unknown',
					dot: 'bg-gray-400',
					classes:
						'bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700',
				};
		}
	});
</script>
