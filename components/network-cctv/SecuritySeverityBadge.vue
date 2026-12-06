<template>
	<UBadge :color="badgeColor" variant="subtle" size="xs" class="font-semibold">
		{{ severity }}
	</UBadge>
</template>

<script setup lang="ts">
	interface Props {
		severity?: 'Critical' | 'High' | 'Medium' | 'Low' | 'Informational' | string;
	}
	const props = withDefaults(defineProps<Props>(), {
		severity: 'Informational',
	});

	const badgeColor = computed(() => {
		switch (props.severity) {
			case 'Critical':
				return 'red';
			case 'High':
				return 'orange';
			case 'Medium':
				return 'amber';
			case 'Low':
				return 'sky';
			default:
				return 'gray';
		}
	});
</script>
