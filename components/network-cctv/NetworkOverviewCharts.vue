<template>
	<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
		<!-- Chart 1: Device Type Distribution -->
		<div
			class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 shadow-sm"
		>
			<div class="flex items-center justify-between mb-3">
				<div>
					<h3 class="text-sm font-semibold text-gray-900 dark:text-white">
						Distribusi Jenis Perangkat
					</h3>
					<p class="text-xs text-gray-500">
						Klasifikasi perangkat hasil Network Discovery
					</p>
				</div>
				<UIcon name="i-heroicons-chart-pie" class="w-5 h-5 text-emerald-500" />
			</div>
			<div ref="typeChartEl" class="w-full h-60 relative">
				<div
					v-if="!byDeviceType.length"
					class="absolute inset-0 flex items-center justify-center text-xs text-gray-400"
				>
					Belum ada perangkat terdeteksi. Jalankan Network Scan terlebih dahulu.
				</div>
			</div>
		</div>

		<!-- Chart 2: Top Network & CCTV Vendors -->
		<div
			class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 shadow-sm"
		>
			<div class="flex items-center justify-between mb-3">
				<div>
					<h3 class="text-sm font-semibold text-gray-900 dark:text-white">
						Top Vendor Terdeteksi
					</h3>
					<p class="text-xs text-gray-500">
						Berdasarkan MAC OUI, ONVIF, & HTTP Banner
					</p>
				</div>
				<UIcon name="i-heroicons-chart-bar" class="w-5 h-5 text-cyan-500" />
			</div>
			<div ref="vendorChartEl" class="w-full h-60 relative">
				<div
					v-if="!byVendor.length"
					class="absolute inset-0 flex items-center justify-center text-xs text-gray-400"
				>
					Belum ada data vendor perangkat.
				</div>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
	import * as echarts from 'echarts';

	interface Props {
		byDeviceType: Array<{ type: string; count: number }>;
		byVendor: Array<{ vendor: string; count: number }>;
	}

	const props = defineProps<Props>();

	const typeChartEl = ref<HTMLElement | null>(null);
	const vendorChartEl = ref<HTMLElement | null>(null);
	let typeChart: echarts.ECharts | null = null;
	let vendorChart: echarts.ECharts | null = null;

	const TYPE_LABELS: Record<string, string> = {
		cctv: 'CCTV / IP Camera',
		router: 'Router / Switch / AP',
		server: 'Server / NAS',
		workstation: 'PC / Laptop',
		iot: 'Perangkat IoT',
		printer: 'Printer Jaringan',
		unknown: 'Lainnya / Unknown',
	};

	function renderCharts() {
		if (typeChartEl.value) {
			if (!typeChart) typeChart = echarts.init(typeChartEl.value);
			if (props.byDeviceType.length > 0) {
				typeChart.setOption({
					tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
					legend: {
						bottom: 0,
						textStyle: { fontSize: 11, color: '#6b7280' },
					},
					color: [
						'#10b981',
						'#06b6d4',
						'#6366f1',
						'#f59e0b',
						'#ec4899',
						'#8b5cf6',
						'#9ca3af',
					],
					series: [
						{
							name: 'Perangkat',
							type: 'pie',
							radius: ['42%', '68%'],
							center: ['50%', '42%'],
							avoidLabelOverlap: true,
							label: { show: false },
							data: props.byDeviceType.map((d) => ({
								name: TYPE_LABELS[d.type] || d.type,
								value: d.count,
							})),
						},
					],
				});
			} else {
				typeChart.clear();
			}
		}

		if (vendorChartEl.value) {
			if (!vendorChart) vendorChart = echarts.init(vendorChartEl.value);
			if (props.byVendor.length > 0) {
				const reversed = [...props.byVendor].reverse();
				vendorChart.setOption({
					tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
					grid: { left: '3%', right: '8%', top: '6%', bottom: '8%', containLabel: true },
					xAxis: {
						type: 'value',
						minInterval: 1,
						axisLabel: { fontSize: 11, color: '#6b7280' },
						splitLine: { lineStyle: { type: 'dashed', color: '#e5e7eb' } },
					},
					yAxis: {
						type: 'category',
						data: reversed.map((v) => v.vendor),
						axisLabel: { fontSize: 11, color: '#6b7280', width: 110, overflow: 'truncate' },
					},
					series: [
						{
							name: 'Jumlah Unit',
							type: 'bar',
							barMaxWidth: 20,
							itemStyle: { color: '#0891b2', borderRadius: [0, 6, 6, 0] },
							data: reversed.map((v) => v.count),
						},
					],
				});
			} else {
				vendorChart.clear();
			}
		}
	}

	function onResize() {
		typeChart?.resize();
		vendorChart?.resize();
	}

	watch(
		() => [props.byDeviceType, props.byVendor],
		() => nextTick(renderCharts),
		{ deep: true },
	);

	onMounted(() => {
		renderCharts();
		window.addEventListener('resize', onResize);
	});

	onUnmounted(() => {
		window.removeEventListener('resize', onResize);
		typeChart?.dispose();
		vendorChart?.dispose();
	});
</script>
