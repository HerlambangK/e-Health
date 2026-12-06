<template>
	<div class="p-4 sm:p-6 max-w-[1600px] mx-auto space-y-6">
		<!-- Header -->
		<div
			class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-gray-200 dark:border-gray-800"
		>
			<div class="flex items-center gap-3">
				<div
					class="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800/60 shadow-sm"
				>
					<UIcon name="i-heroicons-video-camera" class="w-6 h-6" />
				</div>
				<div>
					<h1 class="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
						Network &amp; CCTV Monitoring
					</h1>
					<p class="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-0.5">
						Pemindaian jaringan LAN terotorisasi, ONVIF/RTSP CCTV discovery, dan dashboard live monitoring terpusat.
					</p>
				</div>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<UButton
					v-if="isAdmin"
					icon="i-heroicons-bolt"
					color="indigo"
					variant="solid"
					size="sm"
					:loading="runningAutonomous"
					@click="runAutonomousDiscovery"
				>
					DISCOVER MY CCTV NETWORK
				</UButton>
				<UButton
					to="/network-cctv/monitoring"
					icon="i-heroicons-tv"
					color="emerald"
					variant="solid"
					size="sm"
				>
					Buka Wall Monitoring
				</UButton>
				<UButton
					v-if="isAdmin"
					icon="i-heroicons-plus"
					color="primary"
					variant="soft"
					size="sm"
					@click="openManualCameraModal"
				>
					Tambah CCTV Manual
				</UButton>
				<UButton
					icon="i-heroicons-arrow-path"
					color="gray"
					variant="ghost"
					size="sm"
					:loading="isRefreshingAll"
					@click="refreshAll"
				>
					Segarkan
				</UButton>
			</div>
		</div>

		<!-- Tabs Navigation -->
		<UTabs
			v-model="selectedTab"
			:items="tabs"
			class="w-full"
			:ui="{
				list: {
					background: 'bg-gray-100 dark:bg-gray-800/80 p-1 rounded-xl',
					marker: { wrapper: 'shadow-sm' },
					tab: { active: 'text-emerald-700 dark:text-emerald-400 font-semibold' },
				},
			}"
		>
			<!-- TAB A: NETWORK OVERVIEW -->
			<template #overview>
				<div class="mt-5 space-y-6">
					<!-- Onboarding Banner when local subnet detected but not yet approved -->
					<div
						v-if="isAdmin && (overview.summary?.approvedSubnets ?? 0) === 0 && interfaces.length > 0"
						class="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
					>
						<div class="flex items-start gap-3">
							<UIcon name="i-heroicons-signal" class="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
							<div>
								<h3 class="text-sm font-bold text-emerald-900 dark:text-emerald-200">
									Interface Jaringan Lokal Terdeteksi: {{ interfaces[0].subnet }}
								</h3>
								<p class="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
									Data masih kosong karena subnet lokal belum disetujui untuk pemindaian. Setujui subnet ini dan mulai pemindaian untuk mendeteksi perangkat &amp; CCTV secara otomatis.
								</p>
							</div>
						</div>
						<UButton
							color="emerald"
							size="sm"
							icon="i-heroicons-play"
							:loading="startingScan"
							@click="approveAndScanInterface(interfaces[0])"
						>
							Setujui &amp; Mulai Scan ({{ interfaces[0].subnet }})
						</UButton>
					</div>

					<!-- KPI Cards Row -->
					<div class="grid grid-cols-2 md:grid-cols-4 gap-4">
						<div class="p-4 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
							<div class="flex items-center justify-between">
								<span class="text-xs text-gray-500">Perangkat Terdeteksi</span>
								<UIcon name="i-heroicons-server-stack" class="w-4 h-4 text-cyan-500" />
							</div>
							<p class="text-2xl font-bold text-gray-900 dark:text-white mt-1">
								{{ overview.summary?.totalDevices ?? 0 }}
							</p>
							<div class="mt-2 flex items-center gap-2 text-[11px]">
								<span class="text-emerald-600 font-semibold">● {{ overview.summary?.onlineDevices ?? 0 }} Online</span>
								<span class="text-rose-500 font-semibold">● {{ overview.summary?.offlineDevices ?? 0 }} Offline</span>
							</div>
						</div>

						<div class="p-4 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
							<div class="flex items-center justify-between">
								<span class="text-xs text-gray-500">CCTV Teridentifikasi</span>
								<UIcon name="i-heroicons-video-camera" class="w-4 h-4 text-emerald-500" />
							</div>
							<p class="text-2xl font-bold text-gray-900 dark:text-white mt-1">
								{{ overview.summary?.cctvIdentifiedOnNetwork ?? 0 }}
								<span class="text-xs font-normal text-gray-400">/ {{ overview.summary?.totalCctvRegistered ?? 0 }} terdaftar</span>
							</p>
							<div class="mt-2 flex items-center gap-2 text-[11px]">
								<span class="text-emerald-600 font-semibold">● {{ overview.summary?.cctvOnline ?? 0 }} Online</span>
								<span class="text-rose-500 font-semibold">● {{ overview.summary?.cctvOffline ?? 0 }} Offline</span>
							</div>
						</div>

						<div class="p-4 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
							<div class="flex items-center justify-between">
								<span class="text-xs text-gray-500">IP Terdeteksi / Subnet Izin</span>
								<UIcon name="i-heroicons-globe-alt" class="w-4 h-4 text-indigo-500" />
							</div>
							<p class="text-2xl font-bold text-gray-900 dark:text-white mt-1">
								{{ overview.summary?.uniqueIpCount ?? 0 }}
								<span class="text-xs font-normal text-gray-400">IPs</span>
							</p>
							<p class="mt-2 text-[11px] text-gray-500">
								{{ overview.summary?.approvedSubnets ?? 0 }} subnet disetujui admin
							</p>
						</div>

						<div class="p-4 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
							<div class="flex items-center justify-between">
								<span class="text-xs text-gray-500">Network Scan Terakhir</span>
								<UIcon name="i-heroicons-clock" class="w-4 h-4 text-amber-500" />
							</div>
							<p class="text-sm font-bold text-gray-900 dark:text-white mt-2">
								{{ formatDateTime(overview.summary?.lastScanAt) }}
							</p>
							<p class="mt-2 text-[11px] text-gray-500 font-mono">
								{{ overview.summary?.lastScanSubnet || 'Belum ada riwayat scan' }}
							</p>
						</div>
					</div>

					<!-- ECharts Row -->
					<NetworkOverviewCharts
						:by-device-type="overview.charts?.byDeviceType || []"
						:by-vendor="overview.charts?.byVendor || []"
					/>

					<!-- Security Assessment & Network Segmentation Row -->
					<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
						<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3">
							<div class="flex items-center justify-between">
								<h3 class="text-sm font-semibold text-gray-900 dark:text-white">
									Security Risk Assessment Summary
								</h3>
								<span class="text-[11px] text-gray-400">Non-Destructive Audit</span>
							</div>
							<div class="grid grid-cols-5 gap-2 text-center">
								<div
									v-for="sev in ['Critical', 'High', 'Medium', 'Low', 'Informational']"
									:key="sev"
									class="p-2 rounded-lg bg-gray-50 dark:bg-gray-800/50 space-y-1"
								>
									<NetworkCctvSecuritySeverityBadge :severity="sev" />
									<p class="text-base font-bold text-gray-900 dark:text-white">
										{{ overview.securitySummary?.riskBreakdown?.[sev] ?? 0 }}
									</p>
								</div>
							</div>
							<div class="flex flex-wrap gap-2 pt-2 border-t border-gray-100 dark:border-gray-800 text-[11px]">
								<span class="text-gray-400">Identifikasi CCTV:</span>
								<span
									v-for="(cnt, lvl) in overview.securitySummary?.confidenceBreakdown || {}"
									:key="lvl"
									class="px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 font-medium text-gray-700 dark:text-gray-300"
								>
									{{ lvl }}: <strong>{{ cnt }}</strong>
								</span>
							</div>
						</div>

						<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3">
							<div class="flex items-center justify-between">
								<h3 class="text-sm font-semibold text-gray-900 dark:text-white">
									Network Segmentation &amp; Reachability Report
								</h3>
								<UBadge
									:color="overview.segmentationReport?.unapprovedDetectedSubnets?.length ? 'amber' : 'emerald'"
									variant="subtle"
									size="xs"
								>
									{{ overview.segmentationReport?.unapprovedDetectedSubnets?.length ? 'Ada Segmen Terpisah' : 'Seluruh Interface Disetujui' }}
								</UBadge>
							</div>
							<div class="space-y-2 text-xs">
								<div>
									<p class="text-[11px] text-gray-500 mb-1">Segmen Diotorisasi &amp; Terjangkau ({{ overview.segmentationReport?.reachableApprovedSubnets?.length || 0 }}):</p>
									<div class="flex flex-wrap gap-1.5">
										<UBadge
											v-for="sub in overview.segmentationReport?.reachableApprovedSubnets || []"
											:key="sub"
											color="emerald"
											variant="subtle"
											size="xs"
											class="font-mono"
										>
											{{ sub }}
										</UBadge>
										<span v-if="!overview.segmentationReport?.reachableApprovedSubnets?.length" class="text-gray-400">
											Belum ada subnet disetujui.
										</span>
									</div>
								</div>
								<div v-if="overview.segmentationReport?.unapprovedDetectedSubnets?.length">
									<p class="text-[11px] text-amber-600 dark:text-amber-400 mb-1">
										Segmen Host Terdeteksi Namun Belum Diotorisasi / Terisolasi VLAN:
									</p>
									<div class="flex flex-wrap gap-1.5">
										<UBadge
											v-for="sub in overview.segmentationReport?.unapprovedDetectedSubnets"
											:key="sub"
											color="amber"
											variant="subtle"
											size="xs"
											class="font-mono"
										>
											{{ sub }}
										</UBadge>
									</div>
								</div>
							</div>
						</div>
					</div>

					<!-- Gateway & Recent Scans -->
					<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
						<!-- Streaming Gateway Readiness -->
						<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3">
							<div class="flex items-center justify-between">
								<h3 class="text-sm font-semibold text-gray-900 dark:text-white">
									Status Gateway Streaming &amp; Environment
								</h3>
								<UBadge
									:color="overview.gatewayCapabilities?.preferredMode !== 'direct_http_or_agent' ? 'emerald' : 'amber'"
									variant="subtle"
									size="xs"
								>
									Mode: {{ overview.gatewayCapabilities?.preferredMode || 'checking' }}
								</UBadge>
							</div>
							<div class="space-y-2 text-xs">
								<div class="flex items-center justify-between p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800/50">
									<span class="text-gray-600 dark:text-gray-300">MediaMTX WebRTC (WHEP Low-Latency)</span>
									<UBadge :color="overview.gatewayCapabilities?.mediamtxAvailable ? 'emerald' : 'gray'" size="xs">
										{{ overview.gatewayCapabilities?.mediamtxAvailable ? 'Aktif' : 'Tidak Aktif' }}
									</UBadge>
								</div>
								<div class="flex items-center justify-between p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800/50">
									<span class="text-gray-600 dark:text-gray-300">FFmpeg RTSP → HLS Gateway</span>
									<UBadge :color="overview.gatewayCapabilities?.ffmpegAvailable ? 'emerald' : 'gray'" size="xs">
										{{ overview.gatewayCapabilities?.ffmpegAvailable ? 'Tersedia' : 'Tidak Terpasang' }}
									</UBadge>
								</div>
							</div>
							<p class="text-[11px] text-gray-500">
								Apabila aplikasi berjalan di cloud/Vercel tanpa akses LAN langsung, gunakan menu <strong>Audit &amp; LAN Agent</strong> untuk menjalankan scanner internal.
							</p>
						</div>

						<!-- Recent Scans -->
						<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3">
							<h3 class="text-sm font-semibold text-gray-900 dark:text-white">
								Riwayat Pemindaian Jaringan Terbaru
							</h3>
							<div v-if="!overview.recentScans?.length" class="text-xs text-gray-400 py-6 text-center">
								Belum ada sesi scan dijalankan.
							</div>
							<div v-else class="space-y-2">
								<div
									v-for="s in overview.recentScans"
									:key="s._id"
									class="flex items-center justify-between p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800/50 text-xs"
								>
									<div>
										<span class="font-mono font-semibold text-gray-900 dark:text-white">{{ s.subnet }}</span>
										<span class="text-gray-400 ml-2">({{ s.source === 'agent' ? 'LAN Agent' : 'Server' }})</span>
										<p class="text-[11px] text-gray-500">{{ formatDateTime(s.startedAt) }}</p>
									</div>
									<div class="text-right">
										<UBadge
											:color="s.scanStatus === 'completed' ? 'emerald' : s.scanStatus === 'running' ? 'amber' : 'gray'"
											size="xs"
											variant="subtle"
										>
											{{ s.scanStatus }}
										</UBadge>
										<p class="text-[11px] text-gray-500 mt-0.5">
											{{ s.totalDevices }} devices • {{ s.cctvDetected }} CCTV
										</p>
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>
			</template>

			<!-- TAB B: NETWORK SCANNER -->
			<template #scanner>
				<div class="mt-5 space-y-5">
					<!-- Approved Subnets & Scan Controller -->
					<div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
						<!-- Subnet Whitelist Manager -->
						<div class="lg:col-span-2 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3">
							<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
								<div>
									<h3 class="text-sm font-bold text-gray-900 dark:text-white">
										Interface &amp; Subnet Diizinkan (Authorized Whitelist)
									</h3>
									<p class="text-xs text-gray-500">
										Hanya subnet privat (RFC1918) yang disetujui Admin yang dapat dipindai.
									</p>
								</div>
								<UButton
									v-if="isAdmin"
									icon="i-heroicons-plus"
									size="xs"
									color="primary"
									variant="soft"
									@click="subnetModal.isOpen = true"
								>
									Tambah Subnet CIDR
								</UButton>
							</div>

							<div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
								<table class="w-full text-xs text-left">
									<thead class="bg-gray-50 dark:bg-gray-800/70 text-gray-500">
										<tr>
											<th class="px-3 py-2">Interface / Segmen</th>
											<th class="px-3 py-2">Subnet (CIDR)</th>
											<th class="px-3 py-2">IP Host</th>
											<th class="px-3 py-2">Izin Scan</th>
											<th v-if="isAdmin" class="px-3 py-2 text-right">Aksi</th>
										</tr>
									</thead>
									<tbody class="divide-y divide-gray-100 dark:divide-gray-800">
										<tr v-for="iface in interfaces" :key="iface._id">
											<td class="px-3 py-2 font-medium text-gray-900 dark:text-white">
												{{ iface.name }}
												<UBadge v-if="iface.isSystemDetected" color="gray" variant="soft" size="xs" class="ml-1">
													OS
												</UBadge>
											</td>
											<td class="px-3 py-2 font-mono">{{ iface.subnet }}</td>
											<td class="px-3 py-2 font-mono text-gray-500">{{ iface.ipAddress }}</td>
											<td class="px-3 py-2">
												<UBadge :color="iface.isApproved ? 'emerald' : 'amber'" variant="subtle" size="xs">
													{{ iface.isApproved ? 'Disetujui' : 'Menunggu Izin' }}
												</UBadge>
											</td>
											<td v-if="isAdmin" class="px-3 py-2 text-right space-x-1">
												<UButton
													size="2xs"
													:color="iface.isApproved ? 'amber' : 'emerald'"
													variant="soft"
													@click="toggleSubnetApproval(iface)"
												>
													{{ iface.isApproved ? 'Cabut Izin' : 'Setujui' }}
												</UButton>
												<UButton
													v-if="!iface.isSystemDetected"
													size="2xs"
													color="red"
													variant="ghost"
													icon="i-heroicons-trash"
													@click="deleteSubnet(iface)"
												/>
											</td>
										</tr>
									</tbody>
								</table>
							</div>
						</div>

						<!-- Scan Control Box -->
						<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-4 flex flex-col justify-between">
							<div class="space-y-3">
								<h3 class="text-sm font-bold text-gray-900 dark:text-white">
									Kontrol Network Scanner
								</h3>
								<UFormGroup label="Pilih Subnet Disetujui">
									<USelect
										v-model="scanForm.subnet"
										:options="approvedSubnetOptions"
										placeholder="Pilih subnet yang sudah disetujui..."
									/>
								</UFormGroup>
								<UFormGroup label="Atau Input CIDR Disetujui" help="Contoh: 192.168.1.0/24">
									<UInput v-model="scanForm.subnet" placeholder="192.168.1.0/24" class="font-mono" />
								</UFormGroup>

								<!-- Progress Indicator -->
								<div v-if="activeScan" class="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-2">
									<div class="flex items-center justify-between text-xs font-semibold text-emerald-800 dark:text-emerald-200">
										<span>{{ activeScan.scanStatus === 'running' ? 'Memindai Jaringan...' : `Status: ${activeScan.scanStatus}` }}</span>
										<span class="font-mono">{{ activeScan.progress }}%</span>
									</div>
									<div class="w-full h-2 rounded-full bg-emerald-200 dark:bg-emerald-900 overflow-hidden">
										<div
											class="h-full bg-emerald-600 transition-all duration-300"
											:style="{ width: `${activeScan.progress}%` }"
										></div>
									</div>
									<div class="flex justify-between text-[11px] text-emerald-700 dark:text-emerald-300">
										<span>Host: {{ activeScan.scannedHosts }}/{{ activeScan.totalHosts }}</span>
										<span>Aktif: {{ activeScan.onlineDevices }} • CCTV: {{ activeScan.cctvDetected }}</span>
									</div>
								</div>
							</div>

							<div v-if="isAdmin" class="flex flex-col gap-2">
								<div class="flex gap-2">
									<UButton
										v-if="selectedInterfaceObj && !selectedInterfaceObj.isApproved"
										color="emerald"
										block
										class="flex-1"
										icon="i-heroicons-check-badge"
										:loading="startingScan"
										@click="approveAndScanInterface(selectedInterfaceObj)"
									>
										Setujui &amp; Mulai Scan
									</UButton>
									<UButton
										v-else
										color="emerald"
										block
										class="flex-1"
										icon="i-heroicons-play"
										:loading="startingScan"
										:disabled="activeScan?.scanStatus === 'running' || !scanForm.subnet"
										@click="startScan"
									>
										Start Scan
									</UButton>
									<UButton
										v-if="activeScan?.scanStatus === 'running'"
										color="red"
										variant="soft"
										icon="i-heroicons-stop"
										@click="stopScan(activeScan._id)"
									>
										Stop Scan
									</UButton>
								</div>
							</div>
							<p v-else class="text-xs text-gray-500">
								Hanya Administrator yang dapat menjalankan atau menghentikan pemindaian jaringan.
							</p>
						</div>
					</div>

					<!-- Discovered Devices Filters & Table -->
					<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-4">
						<div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
							<h3 class="text-sm font-bold text-gray-900 dark:text-white">
								Hasil Pemindaian Perangkat Jaringan ({{ devicePagination.total }})
							</h3>
							<div class="flex flex-wrap items-center gap-2">
								<UInput
									v-model="deviceFilters.search"
									icon="i-heroicons-magnifying-glass"
									placeholder="Cari IP / MAC / Hostname..."
									size="xs"
									class="w-48"
								/>
								<USelect
									v-model="deviceFilters.status"
									size="xs"
									class="w-32"
									:options="[
										{ label: 'Semua Status', value: 'all' },
										{ label: 'Online', value: 'online' },
										{ label: 'Offline', value: 'offline' },
									]"
								/>
								<USelect
									v-model="deviceFilters.deviceType"
									size="xs"
									class="w-36"
									:options="[
										{ label: 'Semua Jenis', value: 'all' },
										{ label: 'CCTV', value: 'cctv' },
										{ label: 'Router/AP', value: 'router' },
										{ label: 'Server/NAS', value: 'server' },
										{ label: 'IoT', value: 'iot' },
										{ label: 'Workstation', value: 'workstation' },
										{ label: 'Printer', value: 'printer' },
										{ label: 'Unknown', value: 'unknown' },
									]"
								/>
								<USelect
									v-model="deviceFilters.vendor"
									size="xs"
									class="w-40"
									:options="vendorFilterOptions"
								/>
							</div>
						</div>

						<div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
							<table class="w-full text-xs text-left">
								<thead class="bg-gray-50 dark:bg-gray-800/80 text-gray-500">
									<tr>
										<th class="px-3 py-2.5">IP Address</th>
										<th class="px-3 py-2.5">MAC Address</th>
										<th class="px-3 py-2.5">Hostname</th>
										<th class="px-3 py-2.5">Vendor</th>
										<th class="px-3 py-2.5">Device Type</th>
										<th class="px-3 py-2.5">Confidence</th>
										<th class="px-3 py-2.5">Security Risk</th>
										<th class="px-3 py-2.5">Status</th>
										<th class="px-3 py-2.5">Open Services</th>
										<th class="px-3 py-2.5">Last Seen</th>
										<th class="px-3 py-2.5 text-right">Action</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-gray-100 dark:divide-gray-800">
									<tr v-if="!devices.length">
										<td colspan="11" class="px-4 py-8 text-center text-gray-400">
											Belum ada perangkat sesuai filter.
										</td>
									</tr>
									<tr
										v-for="dev in devices"
										:key="dev._id"
										class="hover:bg-gray-50/70 dark:hover:bg-gray-800/40"
									>
										<td class="px-3 py-2.5 font-mono font-semibold text-gray-900 dark:text-white">
											{{ dev.ipAddress }}
										</td>
										<td class="px-3 py-2.5 font-mono text-gray-600 dark:text-gray-400">
											{{ dev.macAddress || '-' }}
										</td>
										<td class="px-3 py-2.5 text-gray-800 dark:text-gray-200">
											{{ dev.hostname || '-' }}
										</td>
										<td class="px-3 py-2.5">{{ dev.vendor || 'Unknown' }}</td>
										<td class="px-3 py-2.5">
											<UBadge
												:color="dev.deviceType === 'cctv' ? 'emerald' : 'gray'"
												variant="soft"
												size="xs"
											>
												{{ dev.deviceType?.toUpperCase() }}
											</UBadge>
										</td>
										<td class="px-3 py-2.5">
											<UBadge
												:color="confidenceBadgeColor(dev.confidenceLevel)"
												variant="subtle"
												size="xs"
											>
												{{ dev.confidenceLevel || 'Unknown Device' }}
											</UBadge>
										</td>
										<td class="px-3 py-2.5">
											<button
												type="button"
												class="hover:opacity-80 transition-opacity"
												title="Klik untuk melihat Security Assessment"
												@click="openSecurityModal(dev)"
											>
												<NetworkCctvSecuritySeverityBadge
													:severity="dev.securityAssessment?.overallSeverity || 'Informational'"
												/>
											</button>
										</td>
										<td class="px-3 py-2.5">
											<NetworkCctvStatusBadge :status="dev.status" />
										</td>
										<td class="px-3 py-2.5">
											<div class="flex flex-wrap gap-1">
												<span
													v-for="svc in dev.openServices || []"
													:key="svc.port"
													class="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 font-mono text-[10px]"
												>
													{{ svc.port }}/{{ svc.service }}
												</span>
											</div>
										</td>
										<td class="px-3 py-2.5 text-gray-500">
											{{ formatDateTime(dev.lastSeen) }}
										</td>
										<td class="px-3 py-2.5 text-right">
											<UButton
												size="2xs"
												color="gray"
												variant="soft"
												@click="openDeviceDetail(dev)"
											>
												Detail
											</UButton>
										</td>
									</tr>
								</tbody>
							</table>
						</div>

						<div class="flex items-center justify-between pt-2">
							<span class="text-xs text-gray-500">
								Halaman {{ devicePagination.page }} dari {{ devicePagination.totalPages }}
							</span>
							<UPagination
								v-model="devicePagination.page"
								:page-count="devicePagination.pageSize"
								:total="devicePagination.total"
							/>
						</div>
					</div>
				</div>
			</template>

			<!-- TAB C: CCTV DISCOVERY -->
			<template #discovery>
				<div class="mt-5 space-y-5">
					<!-- Discovery Toolbar -->
					<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
						<div>
							<h3 class="text-sm font-bold text-gray-900 dark:text-white">
								CCTV Discovery (ONVIF WS-Discovery, RTSP, HTTP &amp; OUI Multi-Indicator)
							</h3>
							<p class="text-xs text-gray-500 mt-0.5">
								Perangkat hanya diklasifikasikan sebagai CCTV jika lolos multi-indikator protokol/vendor (tidak mengandalkan 1 port saja).
							</p>
						</div>
						<div class="flex items-center gap-2">
							<UButton
								v-if="isAdmin"
								icon="i-heroicons-magnifying-glass-circle"
								color="emerald"
								size="sm"
								:loading="runningCctvDiscovery"
								@click="runCctvDiscovery"
							>
								Scan ONVIF / CCTV Discovery
							</UButton>
							<UButton
								v-if="isAdmin"
								icon="i-heroicons-plus"
								color="gray"
								variant="soft"
								size="sm"
								@click="openManualCameraModal"
							>
								Input Manual
							</UButton>
						</div>
					</div>

					<!-- Registered Cameras & Candidates Table -->
					<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3">
						<h4 class="text-xs font-bold uppercase tracking-wider text-gray-500">
							Daftar Kamera CCTV Terdaftar &amp; Kandidat Terdeteksi
						</h4>

						<div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
							<table class="w-full text-xs text-left">
								<thead class="bg-gray-50 dark:bg-gray-800/80 text-gray-500">
									<tr>
										<th class="px-3 py-2.5">Camera Name</th>
										<th class="px-3 py-2.5">IP &amp; MAC</th>
										<th class="px-3 py-2.5">Vendor &amp; Model</th>
										<th class="px-3 py-2.5">Protokol &amp; Stream URL</th>
										<th class="px-3 py-2.5">Confidence &amp; Auth</th>
										<th class="px-3 py-2.5">Security Risk</th>
										<th class="px-3 py-2.5">Status</th>
										<th class="px-3 py-2.5">Last Seen</th>
										<th class="px-3 py-2.5 text-right">Aksi</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-gray-100 dark:divide-gray-800">
									<tr v-if="!combinedCctvRows.length">
										<td colspan="9" class="px-4 py-8 text-center text-gray-400">
											Belum ada CCTV terdaftar atau kandidat terdeteksi. Jalankan Discovery atau Tambahkan CCTV Manual.
										</td>
									</tr>
									<tr v-for="row in combinedCctvRows" :key="row.key" class="hover:bg-gray-50/70 dark:hover:bg-gray-800/40">
										<td class="px-3 py-2.5">
											<div class="flex items-center gap-1.5 flex-wrap">
												<p class="font-semibold text-gray-900 dark:text-white">
													{{ row.cameraName }}
												</p>
												<UBadge
													v-if="row.deviceRole === 'nvr' || row.deviceRole === 'dvr'"
													color="indigo"
													variant="subtle"
													size="xs"
												>
													{{ row.deviceRole.toUpperCase() }}<span v-if="row.channelNumber"> CH{{ row.channelNumber }}</span>
												</UBadge>
											</div>
											<span
												v-if="row.isRegistered"
												class="text-[10px] text-emerald-600 font-medium"
											>
												{{ row.monitoringEnabled ? 'Monitoring Aktif' : 'Monitoring Nonaktif' }}
											</span>
											<span v-else class="text-[10px] text-amber-600 font-medium">
												Kandidat Discovery (Skor {{ row.cctvScore }}%)
											</span>
										</td>
										<td class="px-3 py-2.5 font-mono">
											<p class="font-medium text-gray-900 dark:text-white">{{ row.ipAddress }}</p>
											<p class="text-[11px] text-gray-500">{{ row.macAddress || '-' }}</p>
										</td>
										<td class="px-3 py-2.5">
											<p class="text-gray-900 dark:text-gray-100">{{ row.manufacturer }} • {{ row.modelName }}</p>
											<p class="text-[11px] font-mono text-gray-500">FW: {{ row.firmwareVersion || '-' }} <span v-if="row.codec">• {{ row.codec }}</span></p>
										</td>
										<td class="px-3 py-2.5 space-y-1">
											<div class="flex flex-wrap gap-1">
												<UBadge :color="row.rtspSupported ? 'emerald' : 'gray'" variant="subtle" size="xs">
													RTSP: {{ row.rtspSupported ? 'Ya' : 'Tidak' }}
												</UBadge>
												<UBadge :color="row.onvifSupported ? 'cyan' : 'gray'" variant="subtle" size="xs">
													ONVIF: {{ row.onvifSupported ? 'Ya' : 'Tidak' }}
												</UBadge>
											</div>
											<p v-if="row.mainStreamUrlDisplay" class="font-mono text-[10px] text-gray-500 truncate max-w-[230px]" :title="row.mainStreamUrlDisplay">
												Main: {{ row.mainStreamUrlDisplay }}
											</p>
											<p v-if="row.subStreamUrlDisplay" class="font-mono text-[10px] text-gray-400 truncate max-w-[230px]" :title="row.subStreamUrlDisplay">
												Sub: {{ row.subStreamUrlDisplay }}
											</p>
										</td>
										<td class="px-3 py-2.5 space-y-1">
											<UBadge :color="confidenceBadgeColor(row.confidenceLevel)" variant="subtle" size="xs">
												{{ row.confidenceLevel || 'Unknown Device' }}
											</UBadge>
											<p v-if="row.authState" class="text-[11px] text-gray-600 dark:text-gray-300">
												Auth: <span class="font-mono font-semibold">{{ row.authState }}</span>
											</p>
											<p v-if="row.diagnosticCode && row.diagnosticCode !== 'ok'" class="text-[10px] font-mono text-amber-600 dark:text-amber-400">
												{{ row.diagnosticCode }}
											</p>
										</td>
										<td class="px-3 py-2.5">
											<button
												type="button"
												class="hover:opacity-80 transition-opacity"
												title="Klik untuk melihat Security Assessment"
												@click="openSecurityModal(row.camera || row.candidate || row)"
											>
												<NetworkCctvSecuritySeverityBadge
													:severity="row.securityAssessment?.overallSeverity || 'Informational'"
												/>
											</button>
										</td>
										<td class="px-3 py-2.5">
											<NetworkCctvStatusBadge :status="row.status" />
										</td>
										<td class="px-3 py-2.5 text-gray-500">{{ formatDateTime(row.lastSeen) }}</td>
										<td class="px-3 py-2.5 text-right">
											<div class="flex items-center justify-end gap-1 flex-wrap">
												<template v-if="row.isRegistered">
													<UButton
														:to="`/network-cctv/cameras/${row.camera._id}`"
														size="2xs"
														color="gray"
														variant="soft"
													>
														View Detail
													</UButton>
													<UButton
														v-if="isAdmin"
														size="2xs"
														color="primary"
														variant="soft"
														@click="openEditCameraModal(row.camera)"
													>
														Configure
													</UButton>
													<UButton
														size="2xs"
														color="emerald"
														variant="soft"
														:loading="testingCameraId === row.camera._id"
														@click="testCameraFromList(row.camera._id)"
													>
														Test
													</UButton>
													<UButton
														size="2xs"
														color="cyan"
														variant="soft"
														@click="openPreviewCamera(row.camera)"
													>
														Preview
													</UButton>
												</template>
												<template v-else>
													<UButton
														v-if="isAdmin"
														size="2xs"
														color="emerald"
														variant="solid"
														@click="openAddCandidateModal(row.candidate)"
													>
														Add to Monitoring
													</UButton>
												</template>
											</div>
										</td>
									</tr>
								</tbody>
							</table>
						</div>
					</div>
				</div>
			</template>

			<!-- TAB D: CCTV LIVE MONITORING -->
			<template #monitoring>
				<div class="mt-5 space-y-4">
					<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 flex flex-wrap items-center justify-between gap-3">
						<div class="flex flex-wrap items-center gap-2">
							<UInput
								v-model="monitorSearch"
								icon="i-heroicons-magnifying-glass"
								placeholder="Cari CCTV / lokasi..."
								size="xs"
								class="w-48"
							/>
							<USelect
								v-model="monitorStatusFilter"
								size="xs"
								class="w-36"
								:options="[
									{ label: 'Semua Status', value: 'all' },
									{ label: 'Online', value: 'online' },
									{ label: 'Offline', value: 'offline' },
								]"
							/>
						</div>

						<div class="flex flex-wrap items-center gap-2">
							<div class="inline-flex items-center rounded-lg border border-gray-200 dark:border-gray-700 p-0.5">
								<button
									v-for="opt in [
										{ label: 'Auto', value: 'auto' },
										{ label: '1', value: 1 },
										{ label: '2', value: 2 },
										{ label: '2x2', value: 4 },
										{ label: '3x3', value: 9 },
										{ label: '4x4', value: 16 },
									]"
									:key="String(opt.value)"
									type="button"
									class="px-2.5 py-1 text-xs font-semibold rounded-md transition-colors"
									:class="
										monitorGridCount === opt.value
											? 'bg-emerald-600 text-white'
											: 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
									"
									@click="() => { monitorGridCount = opt.value; monitorWallPage = 1; }"
								>
									{{ opt.label }}
								</button>
							</div>
							<UButton
								to="/network-cctv/monitoring"
								size="xs"
								color="gray"
								variant="soft"
								icon="i-heroicons-arrows-pointing-out"
							>
								Wall Penuh
							</UButton>
						</div>
					</div>

					<div
						v-if="!filteredMonitoredCameras.length"
						class="space-y-4"
					>
						<div
							v-if="unregisteredCctvCandidates.length"
							class="space-y-3"
						>
							<div class="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
								<div class="text-amber-800 dark:text-amber-200">
									<strong>{{ unregisteredCctvCandidates.length }} CCTV terdeteksi di jaringan lokal</strong>, namun belum ditambahkan ke daftar Live Monitoring. Klik tombol konfigurasi untuk memasukkan port/kredensial resmi dan menampilkan video.
								</div>
							</div>
							<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
								<div
									v-for="cand in unregisteredCctvCandidates"
									:key="cand._id || cand.ipAddress"
									class="rounded-xl bg-gray-950 border border-gray-800 p-5 text-white flex flex-col justify-between space-y-4 min-h-[240px]"
								>
									<div class="flex items-start justify-between gap-3">
										<div>
											<div class="flex items-center gap-2">
												<span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
												<h4 class="text-sm font-bold">{{ cand.modelName || cand.hostname || cand.ipAddress }}</h4>
											</div>
											<p class="text-xs font-mono text-gray-400 mt-0.5">
												{{ cand.ipAddress }} • {{ cand.macAddress || '-' }}
											</p>
										</div>
										<UBadge color="emerald" variant="subtle" size="xs">
											{{ cand.vendor }}
										</UBadge>
									</div>

									<div class="text-xs text-gray-300 space-y-1.5 bg-gray-900 p-3 rounded-lg border border-gray-800">
										<p>Status Jaringan: <strong class="text-emerald-400">ONLINE</strong> • Skor Deteksi: {{ cand.cctvScore }}%</p>
										<p>RTSP (554): <strong :class="cand.rtspSupported ? 'text-emerald-400' : 'text-amber-400'">{{ cand.rtspSupported ? 'Siap Streaming' : 'Belum Aktif di Kamera' }}</strong></p>
										<p v-if="cand.firmwareVersion" class="font-mono text-[11px] text-gray-400">Firmware: {{ cand.firmwareVersion }}</p>
									</div>

									<div class="flex items-center justify-end gap-2">
										<UButton
											v-if="isAdmin"
											color="emerald"
											size="xs"
											icon="i-heroicons-video-camera"
											@click="openAddCandidateModal(cand)"
										>
											Konfigurasi &amp; Tampilkan Live View
										</UButton>
									</div>
								</div>
							</div>
						</div>

						<div
							v-else
							class="p-10 text-center bg-white dark:bg-gray-900 rounded-xl border border-dashed border-gray-300 dark:border-gray-700 text-xs text-gray-500"
						>
							Belum ada kamera dengan Monitoring Aktif. Buka tab <strong>CCTV Discovery</strong> untuk memindai atau menambahkan kamera.
						</div>
					</div>

					<div v-else class="space-y-4">
						<div class="grid gap-4" :class="monitorGridClasses">
							<NetworkCctvVideoTile
								v-for="cam in displayedMonitoredCameras"
								:key="cam._id"
								:camera="cam"
							/>
						</div>
						<div
							v-if="filteredMonitoredCameras.length > effectiveMonitorPageSize"
							class="flex justify-center pt-1"
						>
							<UPagination
								v-model="monitorWallPage"
								:page-count="effectiveMonitorPageSize"
								:total="filteredMonitoredCameras.length"
							/>
						</div>
					</div>
				</div>
			</template>

			<!-- TAB E: AUDIT LOG & INTERNAL LAN AGENT -->
			<template #audit>
				<div class="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-5">
					<!-- Audit Log Table -->
					<div class="lg:col-span-2 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3">
						<div class="flex items-center justify-between">
							<h3 class="text-sm font-bold text-gray-900 dark:text-white">
								Security &amp; Activity Audit Log
							</h3>
							<UButton size="2xs" color="gray" variant="ghost" icon="i-heroicons-arrow-path" @click="loadAuditLogs">
								Refresh
							</UButton>
						</div>

						<div class="overflow-x-auto rounded-lg border border-gray-200 dark:border-gray-800">
							<table class="w-full text-xs text-left">
								<thead class="bg-gray-50 dark:bg-gray-800/80 text-gray-500">
									<tr>
										<th class="px-3 py-2">Waktu</th>
										<th class="px-3 py-2">Aktor</th>
										<th class="px-3 py-2">Aksi</th>
										<th class="px-3 py-2">Ringkasan</th>
										<th class="px-3 py-2">Status</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-gray-100 dark:divide-gray-800">
									<tr v-for="log in auditLogs" :key="log._id">
										<td class="px-3 py-2 text-gray-500 whitespace-nowrap">
											{{ formatDateTime(log.createdAt) }}
										</td>
										<td class="px-3 py-2 font-mono text-[11px]">
											{{ log.actorEmail || 'system' }}
										</td>
										<td class="px-3 py-2 font-mono text-[11px]">{{ log.action }}</td>
										<td class="px-3 py-2 text-gray-800 dark:text-gray-200">
											{{ log.summary }}
										</td>
										<td class="px-3 py-2">
											<UBadge
												:color="log.status === 'success' ? 'emerald' : log.status === 'denied' ? 'amber' : 'red'"
												variant="subtle"
												size="xs"
											>
												{{ log.status }}
											</UBadge>
										</td>
									</tr>
								</tbody>
							</table>
						</div>
					</div>

					<!-- Right Column: Credential Vault & Internal LAN Agent -->
					<div class="space-y-4">
						<!-- Official Camera Credential Vault (AES-256-GCM) -->
						<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-3">
							<div class="flex items-center justify-between">
								<div>
									<h3 class="text-sm font-bold text-gray-900 dark:text-white">
										Official Camera Credential Vault
									</h3>
									<p class="text-[11px] text-gray-500 mt-0.5">
										Terenkripsi AES-256-GCM untuk autodetect kamera resmi tanpa default/brute-force.
									</p>
								</div>
								<UBadge color="emerald" variant="subtle" size="xs">
									AES-256-GCM
								</UBadge>
							</div>

							<div v-if="isAdmin" class="space-y-2 pt-1">
								<UInput v-model="vaultForm.label" size="xs" placeholder="Label Profil (mis: Kredensial NVR Klinik)" />
								<div class="grid grid-cols-2 gap-2">
									<UInput v-model="vaultForm.vendorScope" size="xs" placeholder="Vendor (all / Hikvision / Dahua)" />
									<UInput v-model="vaultForm.subnetScope" size="xs" placeholder="Subnet (all / 192.168.1.0/24)" />
								</div>
								<div class="grid grid-cols-2 gap-2">
									<UInput v-model="vaultForm.username" size="xs" placeholder="Username resmi" />
									<UInput v-model="vaultForm.password" size="xs" type="password" placeholder="Password resmi" />
								</div>
								<div class="flex items-center gap-2">
									<UInput v-model.number="vaultForm.priority" size="xs" type="number" min="1" class="w-24" placeholder="Prioritas" />
									<UButton
										size="xs"
										color="emerald"
										block
										class="flex-1"
										:loading="savingVault"
										@click="saveVaultProfile"
									>
										Simpan ke Vault
									</UButton>
								</div>
							</div>

							<div class="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800">
								<h4 class="text-xs font-semibold text-gray-700 dark:text-gray-300">
									Profil Terenkripsi ({{ vaultProfiles.length }})
								</h4>
								<div v-if="!vaultProfiles.length" class="text-[11px] text-gray-400">
									Belum ada profil kredensial resmi di Vault.
								</div>
								<div
									v-for="vp in vaultProfiles"
									:key="vp._id"
									class="p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800/50 text-xs flex items-center justify-between gap-2"
								>
									<div class="min-w-0">
										<p class="font-semibold truncate">{{ vp.label }}</p>
										<p class="text-[11px] font-mono text-gray-500">
											Vendor: {{ vp.vendorScope }} • Subnet: {{ vp.subnetScope }} • P{{ vp.priority }}
										</p>
										<p v-if="vp.lastUsedAt" class="text-[10px] text-emerald-600">
											Terakhir dipakai: {{ formatDateTime(vp.lastUsedAt) }}
										</p>
									</div>
									<UButton
										v-if="isAdmin"
										size="2xs"
										color="red"
										variant="ghost"
										icon="i-heroicons-trash"
										@click="deleteVaultProfile(vp._id)"
									/>
								</div>
							</div>
						</div>

						<!-- Internal LAN Scanner Agent Manager -->
						<div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-4 space-y-4">
							<div>
								<h3 class="text-sm font-bold text-gray-900 dark:text-white">
									Internal LAN Scanner Agent
								</h3>
								<p class="text-xs text-gray-500 mt-1 leading-relaxed">
									Jika server e-Health di-host di cloud/Vercel (tidak punya akses ke IP lokal klinik), jalankan Agent ringan ini pada PC/Raspberry Pi di LAN lokal.
								</p>
							</div>

							<div v-if="isAdmin" class="space-y-2">
								<UInput v-model="newAgentName" size="xs" placeholder="Nama Agent (mis: MiniPC Server IGD)" />
								<div class="flex gap-2">
									<UButton size="xs" color="primary" block class="flex-1" :loading="creatingAgent" @click="createAgent">
										Generate Agent Token
									</UButton>
									<UButton
										tag="a"
										href="/api/network/agent/script"
										size="xs"
										color="gray"
										variant="soft"
										icon="i-heroicons-arrow-down-tray"
									>
										Download .mjs
									</UButton>
								</div>
							</div>

							<!-- One-time token display -->
							<div v-if="createdAgentToken" class="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs space-y-1.5">
								<p class="font-bold text-amber-800 dark:text-amber-300">
									Token Agent (Simpan sekarang, tidak tampil lagi):
								</p>
								<code class="block p-2 rounded bg-gray-950 text-emerald-400 font-mono text-[11px] break-all select-all">
									{{ createdAgentToken }}
								</code>
							</div>

							<div class="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800">
								<h4 class="text-xs font-semibold text-gray-700 dark:text-gray-300">
									Agent Terdaftar ({{ agents.length }})
								</h4>
								<div v-for="ag in agents" :key="ag._id" class="p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800/50 text-xs flex items-center justify-between">
									<div>
										<p class="font-semibold">{{ ag.name }}</p>
										<p class="text-[11px] font-mono text-gray-500">
											Prefix: {{ ag.tokenPrefix }}... • {{ ag.status }}
										</p>
									</div>
									<UButton
										v-if="isAdmin"
										size="2xs"
										color="red"
										variant="ghost"
										icon="i-heroicons-trash"
										@click="deleteAgent(ag._id)"
									/>
								</div>
							</div>
						</div>
					</div>
				</div>
			</template>
		</UTabs>

		<!-- MODAL: ADD APPROVED SUBNET -->
		<UModal v-model="subnetModal.isOpen">
			<UCard>
				<template #header>
					<div class="flex items-center justify-between">
						<h3 class="text-base font-bold">Tambah Subnet LAN Disetujui</h3>
						<UButton color="gray" variant="ghost" icon="i-heroicons-x-mark" @click="subnetModal.isOpen = false" />
					</div>
				</template>
				<div class="space-y-3">
					<UFormGroup label="Nama Segmen" required>
						<UInput v-model="subnetModal.name" placeholder="Contoh: VLAN CCTV Lantai 1" />
					</UFormGroup>
					<UFormGroup label="Subnet CIDR (Hanya IP Privat RFC1918)" required help="Maksimal /22 sampai /32">
						<UInput v-model="subnetModal.subnet" placeholder="192.168.1.0/24" class="font-mono" />
					</UFormGroup>
					<UFormGroup label="Deskripsi">
						<UInput v-model="subnetModal.description" placeholder="Jaringan kamera IP & NVR gedung utama" />
					</UFormGroup>
				</div>
				<template #footer>
					<div class="flex justify-end gap-2">
						<UButton color="gray" variant="ghost" @click="subnetModal.isOpen = false">Batal</UButton>
						<UButton color="primary" :loading="subnetModal.saving" @click="saveNewSubnet">Simpan Subnet</UButton>
					</div>
				</template>
			</UCard>
		</UModal>

		<!-- MODAL: DEVICE DETAIL -->
		<UModal v-model="deviceDetailModal.isOpen" :ui="{ width: 'sm:max-w-lg' }">
			<UCard v-if="deviceDetailModal.device">
				<template #header>
					<div class="flex items-center justify-between">
						<div>
							<h3 class="text-base font-bold font-mono">{{ deviceDetailModal.device.ipAddress }}</h3>
							<p class="text-xs text-gray-500">{{ deviceDetailModal.device.vendor }} • {{ deviceDetailModal.device.deviceType?.toUpperCase() }}</p>
						</div>
						<UButton color="gray" variant="ghost" icon="i-heroicons-x-mark" @click="deviceDetailModal.isOpen = false" />
					</div>
				</template>
				<div class="space-y-3 text-xs">
					<div class="grid grid-cols-2 gap-3">
						<div><span class="text-gray-400">MAC Address:</span> <p class="font-mono font-semibold">{{ deviceDetailModal.device.macAddress || '-' }}</p></div>
						<div><span class="text-gray-400">Hostname:</span> <p class="font-semibold">{{ deviceDetailModal.device.hostname || '-' }}</p></div>
						<div><span class="text-gray-400">Latency:</span> <p class="font-mono">{{ deviceDetailModal.device.latencyMs ?? '-' }} ms</p></div>
						<div><span class="text-gray-400">CCTV Score:</span> <p class="font-mono">{{ deviceDetailModal.device.cctvScore }}/100</p></div>
					</div>
					<div v-if="deviceDetailModal.device.cctvIndicators?.length">
						<span class="text-gray-400">Indikator Terdeteksi:</span>
						<ul class="mt-1 list-disc list-inside text-emerald-700 dark:text-emerald-400">
							<li v-for="(ind, i) in deviceDetailModal.device.cctvIndicators" :key="i">{{ ind }}</li>
						</ul>
					</div>
					<div>
						<span class="text-gray-400">Open Ports &amp; Services:</span>
						<div class="flex flex-wrap gap-1.5 mt-1">
							<UBadge v-for="s in deviceDetailModal.device.openServices || []" :key="s.port" color="gray" variant="soft" size="xs">
								{{ s.port }}/{{ s.protocol }} ({{ s.service }})
							</UBadge>
						</div>
					</div>
				</div>
				<template #footer>
					<div class="flex justify-end gap-2">
						<UButton
							v-if="isAdmin && !deviceDetailModal.device.registeredCamera"
							color="emerald"
							size="xs"
							@click="() => { const d = deviceDetailModal.device; deviceDetailModal.isOpen = false; openAddCandidateModal(d); }"
						>
							Daftarkan sebagai CCTV
						</UButton>
						<UButton color="gray" variant="soft" size="xs" @click="deviceDetailModal.isOpen = false">Tutup</UButton>
					</div>
				</template>
			</UCard>
		</UModal>

		<!-- MODAL: PREVIEW SINGLE CAMERA -->
		<UModal v-model="previewModal.isOpen" :ui="{ width: 'sm:max-w-3xl' }">
			<UCard v-if="previewModal.camera">
				<template #header>
					<div class="flex items-center justify-between">
						<h3 class="text-base font-bold">Live Preview: {{ previewModal.camera.cameraName }}</h3>
						<UButton color="gray" variant="ghost" icon="i-heroicons-x-mark" @click="previewModal.isOpen = false" />
					</div>
				</template>
				<NetworkCctvVideoTile :camera="previewModal.camera" />
			</UCard>
		</UModal>

		<!-- MODAL: CAMERA CONFIG (AUTO CANDIDATE / EDIT / MANUAL) -->
		<CameraConfigModal
			v-model="cameraModal.isOpen"
			:initial-camera="cameraModal.initialCamera"
			:candidate-device="cameraModal.candidateDevice"
			@saved="handleCameraSaved"
		/>

		<!-- MODAL: NON-DESTRUCTIVE SECURITY ASSESSMENT -->
		<NetworkCctvSecurityAssessmentModal
			v-model="securityModal.isOpen"
			:target="securityModal.target"
		/>
	</div>
</template>

<script setup lang="ts">
	import { normalizeRole } from '~/utils/permissions';
	import {
		paginateWallCameras,
		resolveAdaptiveGridCount,
		resolveGridLayoutClasses,
		type WallGridMode,
	} from '~/utils/cctv-layout';
	import NetworkCctvStatusBadge from '~/components/network-cctv/StatusBadge.vue';
	import NetworkCctvSecuritySeverityBadge from '~/components/network-cctv/SecuritySeverityBadge.vue';
	import NetworkCctvSecurityAssessmentModal from '~/components/network-cctv/SecurityAssessmentModal.vue';
	import NetworkOverviewCharts from '~/components/network-cctv/NetworkOverviewCharts.vue';
	import NetworkCctvVideoTile from '~/components/network-cctv/CctvVideoTile.vue';
	import CameraConfigModal from '~/components/network-cctv/CameraConfigModal.vue';

	useHead({
		title: 'Network & CCTV Monitoring - e-Health',
	});

	const toast = useToast();
	const { data: session } = useAuth();
	const { on, off } = useSocket();

	const isAdmin = computed(
		() => normalizeRole(session.value?.user?.role) === 'admin',
	);

	const selectedTab = ref(0);
	const tabs = [
		{ label: 'Network Overview', slot: 'overview', icon: 'i-heroicons-squares-2x2' },
		{ label: 'Network Scanner', slot: 'scanner', icon: 'i-heroicons-signal' },
		{ label: 'CCTV Discovery', slot: 'discovery', icon: 'i-heroicons-magnifying-glass' },
		{ label: 'CCTV Live Monitoring', slot: 'monitoring', icon: 'i-heroicons-video-camera' },
		{ label: 'Audit, Vault & LAN Agent', slot: 'audit', icon: 'i-heroicons-shield-check' },
	];

	const isRefreshingAll = ref(false);
	const runningAutonomous = ref(false);
	const overview = ref<any>({ summary: {}, charts: {}, recentScans: [], gatewayCapabilities: {}, securitySummary: {}, segmentationReport: {} });
	const interfaces = ref<any[]>([]);
	const activeScan = ref<any>(null);
	const startingScan = ref(false);
	const scanForm = reactive({ subnet: '' });

	// Devices & pagination
	const devices = ref<any[]>([]);
	const vendors = ref<string[]>([]);
	const devicePagination = reactive({ page: 1, pageSize: 15, total: 0, totalPages: 1 });
	const deviceFilters = reactive({ search: '', status: 'all', deviceType: 'all', vendor: 'all' });

	// CCTV Discovery & Cameras
	const cameras = ref<any[]>([]);
	const cctvCandidates = ref<any[]>([]);
	const runningCctvDiscovery = ref(false);
	const testingCameraId = ref<string | null>(null);

	// Monitoring Grid
	const monitorSearch = ref('');
	const monitorStatusFilter = ref('all');
	const monitorGridCount = ref<WallGridMode>('auto');
	const monitorWallPage = ref(1);

	// Audit, Credential Vault & Agents
	const auditLogs = ref<any[]>([]);
	const vaultProfiles = ref<any[]>([]);
	const savingVault = ref(false);
	const vaultForm = reactive({
		label: '',
		vendorScope: 'all',
		subnetScope: 'all',
		username: '',
		password: '',
		priority: 1,
	});
	const agents = ref<any[]>([]);
	const newAgentName = ref('');
	const creatingAgent = ref(false);
	const createdAgentToken = ref('');

	// Modals
	const subnetModal = reactive({ isOpen: false, saving: false, name: '', subnet: '', description: '' });
	const deviceDetailModal = reactive({ isOpen: false, device: null as any });
	const previewModal = reactive({ isOpen: false, camera: null as any });
	const securityModal = reactive({ isOpen: false, target: null as any });
	const cameraModal = reactive({
		isOpen: false,
		initialCamera: null as any,
		candidateDevice: null as any,
	});

	let scanPollTimer: ReturnType<typeof setInterval> | null = null;

	const approvedSubnetOptions = computed(() =>
		interfaces.value
			.filter((i) => i.status === 'active')
			.map((i) => ({
				label: i.isApproved
					? `${i.name}`
					: `${i.name} (Menunggu Izin Admin)`,
				value: i.subnet,
			})),
	);

	const selectedInterfaceObj = computed(() =>
		interfaces.value.find((i) => i.subnet === scanForm.subnet) || null,
	);

	const vendorFilterOptions = computed(() => [
		{ label: 'Semua Vendor', value: 'all' },
		...vendors.value.filter(Boolean).map((v) => ({ label: v, value: v })),
	]);

	const combinedCctvRows = computed(() => {
		const rows: any[] = [];
		const seenIps = new Set<string>();
		const candidateByIp = new Map<string, any>();
		for (const cand of cctvCandidates.value) {
			candidateByIp.set(cand.ipAddress, cand);
		}

		for (const cam of cameras.value) {
			seenIps.add(cam.ipAddress);
			const cand = candidateByIp.get(cam.ipAddress);
			rows.push({
				key: `cam_${cam._id}`,
				isRegistered: true,
				camera: cam,
				candidate: cand,
				cameraName: cam.cameraName,
				deviceRole: cam.deviceRole || cand?.deviceRole || 'camera',
				channelNumber: cam.channelNumber || 1,
				ipAddress: cam.ipAddress,
				macAddress: cam.macAddress || cand?.macAddress,
				manufacturer: cam.manufacturer || cand?.vendor || 'Unknown',
				modelName: cam.modelName || cand?.modelName || '-',
				firmwareVersion: cam.firmwareVersion || cand?.firmwareVersion,
				codec: cam.codec,
				mainStreamUrlDisplay: cam.mainStreamUrlDisplay,
				subStreamUrlDisplay: cam.subStreamUrlDisplay,
				rtspSupported: cam.rtspSupported,
				onvifSupported: cam.onvifSupported,
				confidenceLevel: cand?.confidenceLevel || (cam.rtspSupported || cam.onvifSupported ? 'Confirmed Camera' : 'Probable Camera'),
				cctvScore: cand?.cctvScore,
				cctvIndicators: cand?.cctvIndicators,
				authState: cam.authState,
				diagnosticCode: cam.diagnosticCode,
				securityAssessment: cam.securityAssessment || cand?.securityAssessment,
				status: cam.status,
				monitoringEnabled: cam.monitoringEnabled,
				lastSeen: cam.lastSeen || cam.updatedAt,
			});
		}

		for (const cand of cctvCandidates.value) {
			if (seenIps.has(cand.ipAddress)) continue;
			rows.push({
				key: `cand_${cand._id || cand.ipAddress}`,
				isRegistered: false,
				candidate: cand,
				cameraName: cand.hostname || `Kamera Terdeteksi (${cand.ipAddress})`,
				deviceRole: cand.deviceRole || 'camera',
				ipAddress: cand.ipAddress,
				macAddress: cand.macAddress,
				manufacturer: cand.manufacturer || cand.vendor || 'Unknown',
				modelName: cand.modelName || 'Discovered IP Device',
				firmwareVersion: cand.firmwareVersion,
				rtspSupported: cand.rtspSupported,
				onvifSupported: cand.onvifSupported,
				confidenceLevel: cand.confidenceLevel || 'Possible Camera',
				cctvIndicators: cand.cctvIndicators,
				securityAssessment: cand.securityAssessment,
				status: cand.status,
				cctvScore: cand.cctvScore,
				lastSeen: cand.lastSeen,
			});
		}

		return rows;
	});

	const filteredMonitoredCameras = computed(() => {
		return cameras.value.filter((c) => {
			if (!c.monitoringEnabled) return false;
			if (monitorStatusFilter.value !== 'all' && c.status !== monitorStatusFilter.value) {
				return false;
			}
			if (monitorSearch.value.trim()) {
				const q = monitorSearch.value.toLowerCase();
				return `${c.cameraName} ${c.ipAddress} ${c.location || ''}`.toLowerCase().includes(q);
			}
			return true;
		});
	});

	const unregisteredCctvCandidates = computed(() => {
		const registeredIps = new Set(cameras.value.map((c) => c.ipAddress));
		return cctvCandidates.value.filter((cand) => !registeredIps.has(cand.ipAddress));
	});

	const effectiveMonitorGridCount = computed(() =>
		resolveAdaptiveGridCount(monitorGridCount.value, filteredMonitoredCameras.value.length),
	);

	const effectiveMonitorPageSize = computed(() => effectiveMonitorGridCount.value);

	const displayedMonitoredCameras = computed(() =>
		paginateWallCameras(filteredMonitoredCameras.value, monitorWallPage.value, effectiveMonitorPageSize.value),
	);

	const monitorGridClasses = computed(() =>
		resolveGridLayoutClasses(effectiveMonitorGridCount.value, true),
	);

	function confidenceBadgeColor(level?: string) {
		switch (level) {
			case 'Confirmed Camera':
				return 'emerald';
			case 'Probable Camera':
				return 'cyan';
			case 'Possible Camera':
				return 'amber';
			default:
				return 'gray';
		}
	}

	function openSecurityModal(target: any) {
		securityModal.target = target;
		securityModal.isOpen = true;
	}

	function formatDateTime(val?: string | null) {
		if (!val) return '-';
		return new Date(val).toLocaleString('id-ID');
	}

	async function loadOverview() {
		const res: any = await $fetch('/api/network/overview');
		if (res?.data) overview.value = res.data;
	}

	async function loadInterfaces() {
		const res: any = await $fetch('/api/network/interfaces');
		interfaces.value = res?.data?.interfaces || [];
		if (!scanForm.subnet && interfaces.value.length > 0) {
			const approved = interfaces.value.find((i) => i.isApproved && i.status === 'active');
			scanForm.subnet = approved?.subnet || interfaces.value[0].subnet;
		}
	}

	async function approveAndScanInterface(iface: any) {
		startingScan.value = true;
		try {
			await $fetch(`/api/network/interfaces/${iface._id}`, {
				method: 'PUT',
				body: { isApproved: true, status: 'active' },
			});
			scanForm.subnet = iface.subnet;
			await loadInterfaces();
			await startScan();
			selectedTab.value = 1; // Switch to Network Scanner tab to show real-time progress
		} catch (err: any) {
			toast.add({
				title: 'Gagal menyetujui & memulai scan',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
			startingScan.value = false;
		}
	}

	async function loadScans() {
		const res: any = await $fetch('/api/network/scans');
		activeScan.value = res?.data?.activeScan || null;
		if (activeScan.value?.scanStatus === 'running') {
			ensureScanPolling();
		} else {
			stopScanPolling();
		}
	}

	async function loadDevices() {
		const res: any = await $fetch('/api/network/devices', {
			params: {
				page: devicePagination.page,
				pageSize: devicePagination.pageSize,
				search: deviceFilters.search,
				status: deviceFilters.status,
				deviceType: deviceFilters.deviceType,
				vendor: deviceFilters.vendor,
			},
		});
		devices.value = res?.data?.items || [];
		vendors.value = res?.data?.vendors || [];
		if (res?.meta) {
			devicePagination.total = res.meta.total || 0;
			devicePagination.totalPages = res.meta.totalPages || 1;
		}
	}

	async function loadCameras() {
		const [camRes, candRes]: any = await Promise.all([
			$fetch('/api/cctv/cameras?pageSize=100'),
			$fetch('/api/network/devices?deviceType=cctv&pageSize=100'),
		]);
		cameras.value = camRes?.data?.items || [];
		cctvCandidates.value = candRes?.data?.items || [];
	}

	async function loadAuditLogs() {
		const res: any = await $fetch('/api/network/audit-logs?pageSize=30');
		auditLogs.value = res?.data?.items || [];
	}

	async function loadAgents() {
		const res: any = await $fetch('/api/network/agent');
		agents.value = res?.data?.agents || [];
	}

	async function loadVaultProfiles() {
		if (!isAdmin.value) return;
		try {
			const res: any = await $fetch('/api/cctv/vault');
			vaultProfiles.value = res?.data?.profiles || [];
		} catch {
			vaultProfiles.value = [];
		}
	}

	async function saveVaultProfile() {
		if (!vaultForm.label.trim() || !vaultForm.username.trim() || !vaultForm.password) {
			toast.add({
				title: 'Data Vault belum lengkap',
				description: 'Label, username, dan password resmi wajib diisi.',
				color: 'amber',
			});
			return;
		}
		savingVault.value = true;
		try {
			await $fetch('/api/cctv/vault', {
				method: 'POST',
				body: {
					label: vaultForm.label.trim(),
					vendorScope: vaultForm.vendorScope.trim() || 'all',
					subnetScope: vaultForm.subnetScope.trim() || 'all',
					username: vaultForm.username.trim(),
					password: vaultForm.password,
					priority: Number(vaultForm.priority) || 1,
				},
			});
			toast.add({
				title: 'Profil Vault Disimpan',
				description: 'Kredensial dienkripsi dengan AES-256-GCM.',
				color: 'emerald',
			});
			vaultForm.label = '';
			vaultForm.username = '';
			vaultForm.password = '';
			await Promise.all([loadVaultProfiles(), loadAuditLogs()]);
		} catch (err: any) {
			toast.add({
				title: 'Gagal menyimpan Vault',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			savingVault.value = false;
		}
	}

	async function deleteVaultProfile(id: string) {
		if (!confirm('Hapus profil kredensial resmi ini dari Vault?')) return;
		await $fetch(`/api/cctv/vault/${id}`, { method: 'DELETE' });
		await Promise.all([loadVaultProfiles(), loadAuditLogs()]);
	}

	async function runAutonomousDiscovery() {
		runningAutonomous.value = true;
		try {
			const res: any = await $fetch('/api/network/autonomous-discovery', {
				method: 'POST',
				body: {
					command: 'DISCOVER MY CCTV NETWORK',
					mode: 'pipeline_and_scan',
					subnet: scanForm.subnet || undefined,
				},
			});
			const pipeline = res?.data?.pipelineResult;
			const startedCount = res?.data?.startedScans?.length || 0;
			toast.add({
				title: 'DISCOVER MY CCTV NETWORK Dijalankan',
				description: `Scan aktif: ${startedCount} subnet • Perangkat: ${pipeline?.processedCandidates ?? 0} (${pipeline?.nvrChannelsDiscovered ?? 0} NVR/DVR CH) • Auto-Stream: ${pipeline?.autoConnectedCameras ?? 0}`,
				color: 'emerald',
			});
			await refreshAll();
		} catch (err: any) {
			toast.add({
				title: 'Autonomous Discovery Gagal',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			runningAutonomous.value = false;
		}
	}

	async function refreshAll() {
		isRefreshingAll.value = true;
		try {
			await Promise.all([
				loadOverview(),
				loadInterfaces(),
				loadScans(),
				loadDevices(),
				loadCameras(),
				loadAuditLogs(),
				loadAgents(),
				loadVaultProfiles(),
			]);
		} catch (err: any) {
			toast.add({
				title: 'Gagal memuat data',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			isRefreshingAll.value = false;
		}
	}

	async function saveNewSubnet() {
		subnetModal.saving = true;
		try {
			await $fetch('/api/network/interfaces', {
				method: 'POST',
				body: {
					name: subnetModal.name,
					subnet: subnetModal.subnet,
					description: subnetModal.description,
					isApproved: true,
				},
			});
			toast.add({ title: 'Subnet ditambahkan & disetujui', color: 'emerald' });
			subnetModal.isOpen = false;
			subnetModal.name = '';
			subnetModal.subnet = '';
			subnetModal.description = '';
			await loadInterfaces();
			await loadOverview();
		} catch (err: any) {
			toast.add({
				title: 'Subnet ditolak',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			subnetModal.saving = false;
		}
	}

	async function toggleSubnetApproval(iface: any) {
		try {
			await $fetch(`/api/network/interfaces/${iface._id}`, {
				method: 'PUT',
				body: { isApproved: !iface.isApproved },
			});
			await loadInterfaces();
			await loadOverview();
		} catch (err: any) {
			toast.add({ title: 'Gagal memperbarui izin', description: err?.message, color: 'red' });
		}
	}

	async function deleteSubnet(iface: any) {
		if (!confirm(`Hapus subnet ${iface.subnet}?`)) return;
		await $fetch(`/api/network/interfaces/${iface._id}`, { method: 'DELETE' });
		await loadInterfaces();
	}

	async function startScan() {
		startingScan.value = true;
		try {
			const res: any = await $fetch('/api/network/scans/start', {
				method: 'POST',
				body: { subnet: scanForm.subnet },
			});
			activeScan.value = res?.data;
			toast.add({
				title: 'Pemindaian Dimulai',
				description: `Scanning subnet ${scanForm.subnet} berjalan di background`,
				color: 'emerald',
			});
			ensureScanPolling();
		} catch (err: any) {
			toast.add({
				title: 'Gagal memulai scan',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			startingScan.value = false;
		}
	}

	async function stopScan(scanId: string) {
		try {
			await $fetch(`/api/network/scans/${scanId}/stop`, { method: 'POST' });
			toast.add({ title: 'Pemindaian dihentikan', color: 'amber' });
			await loadScans();
			await loadDevices();
		} catch (err: any) {
			toast.add({ title: 'Gagal menghentikan scan', description: err?.message, color: 'red' });
		}
	}

	function ensureScanPolling() {
		if (scanPollTimer) return;
		scanPollTimer = setInterval(async () => {
			await loadScans();
			await loadDevices();
			if (!activeScan.value || activeScan.value.scanStatus !== 'running') {
				stopScanPolling();
				await Promise.all([loadOverview(), loadCameras(), loadAuditLogs()]);
			}
		}, 2500);
	}

	function stopScanPolling() {
		if (scanPollTimer) {
			clearInterval(scanPollTimer);
			scanPollTimer = null;
		}
	}

	async function runCctvDiscovery() {
		runningCctvDiscovery.value = true;
		try {
			const res: any = await $fetch('/api/cctv/discovery', { method: 'POST' });
			cctvCandidates.value = res?.data?.candidates || [];
			toast.add({
				title: 'CCTV Discovery Selesai',
				description: `${res?.data?.onvifRespondersCount || 0} ONVIF, ${res?.data?.sadpRespondersCount || 0} Hikvision/EZVIZ SADP merespon — ${cctvCandidates.value.length} kandidat ditemukan`,
				color: 'emerald',
			});
			await Promise.all([loadCameras(), loadOverview(), loadAuditLogs()]);
		} catch (err: any) {
			toast.add({
				title: 'CCTV Discovery gagal',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			runningCctvDiscovery.value = false;
		}
	}

	async function testCameraFromList(camId: string) {
		testingCameraId.value = camId;
		try {
			const res: any = await $fetch(`/api/cctv/cameras/${camId}/test-connection`, {
				method: 'POST',
			});
			const r = res?.data;
			toast.add({
				title: r?.success ? 'Koneksi Berhasil' : 'Koneksi Gagal',
				description: r?.message || '',
				color: r?.success ? 'emerald' : 'red',
			});
			await Promise.all([loadCameras(), loadOverview()]);
		} catch (err: any) {
			toast.add({
				title: 'Uji koneksi gagal',
				description: err?.data?.error?.message || err?.message,
				color: 'red',
			});
		} finally {
			testingCameraId.value = null;
		}
	}

	function openDeviceDetail(dev: any) {
		deviceDetailModal.device = dev;
		deviceDetailModal.isOpen = true;
	}

	function openManualCameraModal() {
		cameraModal.initialCamera = null;
		cameraModal.candidateDevice = null;
		cameraModal.isOpen = true;
	}

	function openAddCandidateModal(cand: any) {
		cameraModal.initialCamera = null;
		cameraModal.candidateDevice = cand;
		cameraModal.isOpen = true;
	}

	function openEditCameraModal(cam: any) {
		cameraModal.initialCamera = cam;
		cameraModal.candidateDevice = null;
		cameraModal.isOpen = true;
	}

	function openPreviewCamera(cam: any) {
		previewModal.camera = cam;
		previewModal.isOpen = true;
	}

	async function handleCameraSaved() {
		await Promise.all([loadCameras(), loadOverview(), loadAuditLogs()]);
	}

	async function createAgent() {
		if (!newAgentName.value.trim()) return;
		creatingAgent.value = true;
		try {
			const res: any = await $fetch('/api/network/agent', {
				method: 'POST',
				body: {
					name: newAgentName.value.trim(),
					approvedSubnets: approvedSubnetOptions.value.map((o) => o.value),
				},
			});
			createdAgentToken.value = res?.data?.oneTimeToken || '';
			newAgentName.value = '';
			await loadAgents();
		} catch (err: any) {
			toast.add({ title: 'Gagal membuat agent', description: err?.message, color: 'red' });
		} finally {
			creatingAgent.value = false;
		}
	}

	async function deleteAgent(id: string) {
		if (!confirm('Cabut token LAN Agent ini?')) return;
		await $fetch(`/api/network/agent/${id}`, { method: 'DELETE' });
		await loadAgents();
	}

	watch(
		() => [
			devicePagination.page,
			deviceFilters.search,
			deviceFilters.status,
			deviceFilters.deviceType,
			deviceFilters.vendor,
		],
		() => {
			loadDevices();
		},
	);

	watch([monitorSearch, monitorStatusFilter], () => {
		monitorWallPage.value = 1;
	});

	function onSocketScanProgress(payload: any) {
		if (activeScan.value && activeScan.value._id === payload.scanId) {
			activeScan.value.progress = payload.progress;
			activeScan.value.scannedHosts = payload.scannedHosts;
			activeScan.value.onlineDevices = payload.onlineDevices;
			activeScan.value.cctvDetected = payload.cctvDetected;
		}
	}

	function onSocketScanCompleted() {
		stopScanPolling();
		refreshAll();
	}

	function onSocketAutonomousCompleted(payload: any) {
		refreshAll();
		if (payload?.processedCandidates !== undefined) {
			toast.add({
				title: 'DISCOVER MY CCTV NETWORK Selesai',
				description: `${payload.processedCandidates} perangkat (${payload.nvrChannelsDiscovered || 0} NVR/DVR CH, ${payload.autoConnectedCameras || 0} auto-stream, ${payload.authRequiredCameras || 0} butuh kredensial)`,
				color: 'emerald',
			});
		}
	}

	onMounted(() => {
		refreshAll();
		on('network:scan-progress', onSocketScanProgress);
		on('network:scan-completed', onSocketScanCompleted);
		on('network:autonomous-completed', onSocketAutonomousCompleted);
	});

	onUnmounted(() => {
		stopScanPolling();
		off('network:scan-progress', onSocketScanProgress);
		off('network:scan-completed', onSocketScanCompleted);
		off('network:autonomous-completed', onSocketAutonomousCompleted);
	});
</script>
