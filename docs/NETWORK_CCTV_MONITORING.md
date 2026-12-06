# Network Scanner & CCTV Live Monitoring

Dokumentasi arsitektur, keamanan, API, dan panduan deployment untuk fitur **Network & CCTV Monitoring** pada sistem e-Health SIMPRS.

---

## 1. Ringkasan Arsitektur

Fitur ini memisahkan antara **Network Discovery**, **CCTV Protocol Detection**, **Credential Encryption**, dan **Video Streaming Gateway**:

- **Database Layer (MongoDB / Mongoose)**:
  - `network_interfaces` (`server/models/NetworkInterface.ts`): Daftar segmen subnet LAN yang diizinkan oleh Admin (`isApproved: true`).
  - `network_scans` (`server/models/NetworkScan.ts`): Riwayat & status job pemindaian asinkron.
  - `network_devices` (`server/models/NetworkDevice.ts`): Inventaris perangkat terdeteksi (IP, MAC, hostname, vendor, service terbuka, indikator CCTV).
  - `cctv_cameras` (`server/models/CctvCamera.ts`): Kamera terdaftar untuk monitoring dengan kredensial terenkripsi AES-256-GCM (`select: false`).
  - `network_audit_logs` (`server/models/NetworkAuditLog.ts`): Jejak audit pemindaian, perubahan konfigurasi, uji koneksi, dan akses live stream.
  - `network_agents` (`server/models/NetworkAgent.ts`): Manajemen token untuk Internal LAN Scanner Agent.

- **Service Layer (`server/services/network/`)**:
  - `network-interface.service.ts`: Deteksi interface OS lokal + validasi whitelist subnet.
  - `ip-scanner.service.ts`: ICMP Ping, pembaca ARP table (`arp -an` / `/proc/net/arp`), TCP port probe, dan reverse DNS.
  - `onvif-discovery.service.ts`: ONVIF WS-Discovery via UDP multicast `239.255.255.250:3702` & unicast, serta ONVIF SOAP `GetDeviceInformation` / `GetProfiles` / `GetStreamUri` dengan WS-UsernameToken Digest.
  - `cctv-detection.service.ts`: Klasifikasi multi-indikator (ONVIF, handshake `RTSP OPTIONS`, MAC OUI, HTTP banner, port SDK). Tidak langsung mengklaim CCTV hanya dari 1 port terbuka.
  - `network-discovery.service.ts`: Worker background pemindaian dengan `AbortController` (mendukung Stop Scan) & update real-time via Socket.IO.
  - `camera-connection.service.ts`: Pengujian koneksi RTSP `DESCRIBE` (Basic & Digest Auth) & parsing SDP codec/resolusi.
  - `rtsp-streaming-gateway.service.ts`: Gateway RTSP → WebRTC (MediaMTX WHEP) / HLS (FFmpeg) / HTTP MJPEG Proxy.
  - `device-status-monitor.service.ts` + `server/tasks/cctv-status.ts`: Pemeriksaan status online/offline berkala tiap 2 menit.

---

## 2. Daftar Endpoint API

| Method | Endpoint | Akses RBAC | Fungsi |
|---|---|---|---|
| `GET` | `/api/network/overview` | `network:read` | Ringkasan KPI jaringan, grafik distribusi, dan status gateway |
| `GET` | `/api/network/interfaces` | `network:read` | Sinkronisasi interface host & daftar subnet |
| `POST` | `/api/network/interfaces` | `network:create` | Tambah subnet LAN privat yang disetujui |
| `PUT` | `/api/network/interfaces/:id` | `network:update` | Setujui / cabut izin pemindaian subnet |
| `DELETE` | `/api/network/interfaces/:id` | `network:delete` | Hapus subnet kustom |
| `GET` | `/api/network/scans` | `network:read` | Riwayat pemindaian & job yang sedang aktif |
| `POST` | `/api/network/scans/start` | `network:create` | Mulai scan asinkron pada subnet yang disetujui |
| `POST` | `/api/network/scans/:id/stop` | `network:create` | Hentikan scan yang sedang berjalan |
| `GET` | `/api/network/devices` | `network:read` | Daftar perangkat terdeteksi (paginated + filter) |
| `GET` | `/api/network/devices/:id` | `network:read` | Detail perangkat & relasi kamera |
| `GET` | `/api/network/audit-logs` | `network:read` | Audit log aktivitas jaringan & CCTV |
| `GET/POST/DELETE` | `/api/network/agent` | `network:*` | Kelola Internal LAN Scanner Agent & token |
| `GET` | `/api/network/agent/script` | `network:read` | Unduh script standalone `ehealth-network-agent.mjs` |
| `POST` | `/api/network/agent/report` | `x-network-agent-token` | Endpoint ingest hasil scan dari Agent di LAN lokal |
| `POST` | `/api/cctv/discovery` | `cctv:create` | Jalankan ONVIF WS-Discovery & agregasi kandidat CCTV |
| `GET` | `/api/cctv/gateway-status` | `cctv:read` | Cek kesiapan MediaMTX WebRTC & FFmpeg |
| `GET` | `/api/cctv/cameras` | `cctv:read` | Daftar kamera CCTV (kredensial tidak pernah dikirim) |
| `POST` | `/api/cctv/cameras` | `cctv:create` | Daftarkan kamera CCTV dengan enkripsi AES-256-GCM |
| `GET` | `/api/cctv/cameras/:id` | `cctv:read` | Detail lengkap kamera & hasil tes terakhir |
| `PUT` | `/api/cctv/cameras/:id` | `cctv:update` | Perbarui konfigurasi & kredensial kamera |
| `DELETE` | `/api/cctv/cameras/:id` | `cctv:delete` | Hapus kamera |
| `POST` | `/api/cctv/cameras/:id/test-connection` | `cctv:create` | Uji koneksi RTSP/HTTP/ONVIF menggunakan kredensial tersimpan |
| `POST` | `/api/cctv/cameras/refresh-status` | `cctv:create` | Refresh status online/offline seluruh kamera termonitor |
| `GET` | `/api/cctv/cameras/:id/stream` | `cctv:read` | Inisiasi sesi streaming (WebRTC WHEP / HLS / MJPEG Proxy) |
| `POST` | `/api/cctv/cameras/:id/whep` | `cctv:read` | Proxy signaling SDP WebRTC WHEP ke MediaMTX |
| `GET` | `/api/cctv/cameras/:id/hls/:file` | `cctv:read` | Penyajian playlist & segmen HLS terotorisasi |
| `GET` | `/api/cctv/cameras/:id/proxy` | `cctv:read` | Proxy HTTP MJPEG / HLS dengan injeksi auth backend |

---

## 3. Keamanan & Kontrol Akses

1. **Whitelist Subnet & Anti-DoS**: Hanya subnet RFC1918 (`/22` hingga `/32`) yang secara eksplisit berstatus `isApproved: true` yang boleh dipindai.
2. **Proteksi SSRF & Command Injection**: `validateCameraStreamUrl()` menolak IP publik, IP metadata cloud (`169.254.169.254`), protokol selain `rtsp/rtsps/http/https`, dan karakter shell berbahaya. Semua eksekusi binary memakai `execFile`/`spawn` dengan `shell: false`.
3. **Enkripsi Kredensial**: Username, password, dan URL kamera dienkripsi dengan **AES-256-GCM** (`CAMERA_SECRET_KEY` atau `AUTH_SECRET` di `.env`) dan diberi atribut Mongoose `select: false`. UI hanya menerima URL ter-masking (`rtsp://<ip>:554/<path>`).
4. **RBAC**:
   - `admin`: Akses penuh (kelola subnet, start/stop scan, tambah/ubah/hapus kamera & kredensial, akses stream).
   - `doctor`, `nurse`, `receptionist`: Hanya membaca status & menonton live monitoring kamera yang aktif.
   - `patient`, `billing`, `pharmacist`: Ditolak (`403 Forbidden`).

---

## 4. Kebutuhan Deployment (Lokal LAN vs Cloud / Vercel)

### A. Server Lokal di Jaringan Rumah Sakit (Direkomendasikan untuk Streaming RTSP)
Untuk memutar kamera **RTSP** langsung di browser (WebRTC / HLS):
1. Set `CAMERA_SECRET_KEY=<random-32-char-secret>` di `.env`.
2. Install gateway pada mesin yang menjalankan Nuxt dan memiliki akses LAN ke kamera. Di macOS: `brew install mediamtx ffmpeg`. Di Ubuntu/Debian: install MediaMTX dan FFmpeg dari repositori/paket resminya.
3. Untuk **WebRTC low-latency (prioritas utama)**, edit konfigurasi MediaMTX (Homebrew biasanya `/opt/homebrew/etc/mediamtx.yml`) agar API v3 aktif dan gateway mengiklankan IP LAN server:
  ```yaml
  api: yes
  apiAddress: 127.0.0.1:9997
  webrtcAddress: :8889
  webrtcLocalUDPAddress: :8189
  webrtcAdditionalHosts: [192.168.1.10]
  ```
  Ganti `192.168.1.10` dengan IP LAN mesin server, lalu restart MediaMTX (`brew services restart mediamtx`). Izinkan UDP `8189` serta TCP `8889` pada firewall. Alamat tambahan ini diperlukan karena signaling diteruskan melalui Nuxt, tetapi video WebRTC dikirim langsung antara browser dan gateway.
4. Untuk **HLS fallback**, FFmpeg harus tersedia di `PATH` server. Aplikasi otomatis memilih MediaMTX jika aktif, lalu FFmpeg jika tersedia.
5. Jalankan aplikasi di server yang sama dengan gateway. Untuk akses dari komputer lain di LAN, jalankan Nuxt dengan host `0.0.0.0`, lalu akses melalui IP LAN server; pastikan firewall mengizinkan port aplikasi, TCP `8889`, dan UDP `8189`.
6. Tambahkan kamera memakai IP LAN tetap/reservasi DHCP, port RTSP (umumnya `554`), stream path sesuai merek/model, serta kredensial kamera. Pilih protokol yang benar; port HTTP untuk MJPEG/HLS otomatis dimulai dari `80` dan tetap dapat diubah. Gunakan **Test Connection** sebelum membuka Live Monitoring.

Untuk kamera RTSP, browser tidak bisa memutar URL RTSP langsung. Jika kedua gateway belum tersedia, kamera dapat disimpan dan diuji, tetapi live video RTSP belum dapat ditampilkan. Kamera HTTP MJPEG/HLS dapat memakai proxy aplikasi tanpa MediaMTX/FFmpeg.

### B. Deployment Cloud (Vercel / VPS Eksternal)
Server cloud tidak berada dalam segmen LAN `192.168.x.x` rumah sakit sehingga tidak bisa memindai IP lokal secara langsung. Untuk mengatasi hal ini:
1. Buka tab **Audit & LAN Agent** pada menu **Network & CCTV Monitoring**.
2. Buat Agent baru & simpan **One-Time Agent Token**.
3. Unduh script **`ehealth-network-agent.mjs`**.
4. Jalankan di Mini PC / Raspberry Pi / Server internal klinik (Node.js ≥ 18):
   ```bash
   AGENT_TOKEN="ehnet_xxxx" SERVER_URL="https://domain-aplikasi-anda" SUBNET="192.168.1.0/24" node ehealth-network-agent.mjs
   ```
Agent internal akan memindai jaringan lokal + ONVIF secara periodik dan mengirimkan hasilnya dengan aman ke aplikasi cloud Anda.
