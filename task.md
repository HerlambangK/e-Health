# e-Health SIMPRS — Task Perbaikan

## Hasil Analisis Komprehensif (11 Juni 2026)

---

## ⛔ KRITIKAL — Data Flow & Security

### 1. `server/middleware/auth.ts` — 10 endpoint tidak terproteksi

**File:** `server/middleware/auth.ts:6-18`
**Masalah:** `mapResource` hanya mapping 10 path API, padahal `utils/permissions.ts` mendefinisikan 20 resource. Endpoint berikut **LOLOS tanpa pengecekan RBAC** karena return early di line 53-55 saat resource `null`:

- `/api/encounter` → "encounter"
- `/api/antrian` → "antrian"
- `/api/resep` → "resep"
- `/api/ranap` → "ranap"
- `/api/rujukan` → "rujukan"
- `/api/tindakan` → "tindakan"
- `/api/icd` → "icd"
- `/api/farmasi` → "farmasi"
- `/api/satusehat` → "satusehat"
- `/api/sinoap` → "sinoap"
  **Fix:** Tambah 10 mapping di `mapResource`.

### 2. Dual Queue System — Job ter-enqueue tidak pernah diproses

**File:** `server/jobs/queue.ts` + `server/tasks/satusehat-sync.ts`
**Masalah:** API endpoint menulis job ke `JobModel` via `enqueue()`, tapi scheduled task `satusehat-sync` membaca dari **SyncLog** (bukan JobModel). Dua mekanisme sync TIDAK TERHUBUNG — semua job yang di-enqueue tidak pernah dieksekusi.
**Fix:** Scheduled task harus membaca dari `JobModel`, atau `processQueue()` harus dipanggil oleh task scheduler. Satukan kedua sistem.

### 3. `server/api/auth/signup.post.ts` — Password confirmation tidak divalidasi

**File:** `server/api/auth/signup.post.ts:15`
**Masalah:** `passwordConfirm` di-destructure dari body tapi tidak pernah dibandingkan dengan `password`. User bisa register dengan password dan konfirmasi yang berbeda.
**Fix:** Tambah validasi `if (body.password !== body.passwordConfirm) return sendApiError(...)`.

### 4. `schemas/Pasien.schema.ts` — Field mismatch dengan model

**File:** `schemas/Pasien.schema.ts`
**Masalah:**

- `gender: z.string()` — model tidak punya field ini (adanya `jenis_kelamin`)
- `birthDate: z.string()` — model tidak punya (adanya `tgl_lahir`)
- `rekamedis: z.string().min(1)` dipaksa **required** saat create pasien — padahal rekamedis dibuat belakangan (circular dependency)
- `dokter: z.string().min(1)` — harus menerima ObjectId, bukan string sembarang
- `emergencyContact: z.string()` — model punya nested object `kontak_darurat`
- `allergies: z.array(z.string())` — model punya `alergi` bukan `allergies`
  **Fix:** Sesuaikan schema dengan field model sebenarnya.

### 5. `schemas/Rekamedis.schema.ts` — `namaPasien` divalidasi sebagai string

**File:** `schemas/Rekamedis.schema.ts:4`
**Masalah:** `namaPasien: z.string()` padahal model menyimpannya sebagai `ObjectId` (ref ke Pasien). Data string akan tersimpan di field ObjectId, **merusak relasi data**.
**Fix:** Ubah ke ObjectId validation atau hapus field ini dari schema (seharusnya pakai `pasienId` yang sudah ada).

### 6. `server/api/encounter/index.post.ts` — Date mutation bug

**File:** `server/api/encounter/index.post.ts:38-41`
**Masalah:**

```typescript
$gte: new Date(today.setHours(0, 0, 0, 0)),
$lt: new Date(today.setHours(23, 59, 59, 999)),
```

`today.setHours(0,0,0,0)` memutasi objek `today`, lalu `today.setHours(23,59,59,999)` memutasi **objek yang sama** lagi. Hasilnya `$gte` juga menjadi 23:59 karena keduanya referensi objek Date yang sama.
**Fix:** Gunakan `new Date(today)` untuk membuat copy sebelum mutasi.

### 7. `server/api/encounter/index.get.ts` — Missing import `getQuery`

**File:** `server/api/encounter/index.get.ts:4`
**Masalah:** Menggunakan `getQuery(event)` tanpa import dari `h3`.
**Fix:** Tambah `import { getQuery } from "h3"`.

### 8. `server/api/encounter/vital-signs.post.ts` — Upsert tanpa required fields

**File:** `server/api/encounter/vital-signs.post.ts:8-23`
**Masalah:** `findOneAndUpdate` dengan `upsert: true` tapi tidak menyediakan field required RekamMedis (`tensiSistol`, `tensiDiastol`, `guladarah`, `kontrolTerakhir`, `obat`, `catatan`). Upsert akan gagal dengan MongoDB validation error.
**Fix:** Gunakan `$setOnInsert` untuk default values, atau cari dulu sebelum upsert, atau hapus `upsert`.

### 9. `middleware/auth-middleware.ts` — Fallback role `pharmacist` hilang

**File:** `middleware/auth-middleware.ts:19-29`
**Masalah:** `fallbackByRole` tidak punya key untuk `pharmacist`. Jika pharmacist mengakses route terlarang, akan error tanpa redirect.
**Fix:** Tambah `pharmacist: "/farmasi"` di `fallbackByRole`.

### 10. `composables/usePasien.ts` — Import service tidak ada

**File:** `composables/usePasien.ts:8`
**Masalah:** Meng-import dari `~/services/pasienService` yang **tidak ada di project**. Composable akan crash saat digunakan.
**Fix:** Ganti import dengan `$fetch` calls langsung ke `/api/pasien`, atau buat service file.

---

## 🔴 HIGH — Data Integrity & Consistency

### 11. `server/api/ranap/discharge.post.ts` — Route param salah

**File:** `server/api/ranap/discharge.post.ts:8`
**Masalah:** `getRouterParam(event, "id")` pada endpoint POST `/api/ranap/discharge` (bukan dynamic route `[id]`) akan selalu return `undefined`. Hanya bisa via `body.ranapId`.
**Fix:** Pindahkan file ke `server/api/ranap/[id]/discharge.post.ts` atau hapus `getRouterParam`.

### 12. `server/api/resep/index.post.ts` — Enqueue duplikat per item

**File:** `server/api/resep/index.post.ts:34-41`
**Masalah:** Loop `for (const item of resep.items)` meng-enqueue N job dengan `resourceId` yang sama (`resep._id`). Menghasilkan job identik berganda.
**Fix:** Enqueue sekali di luar loop, atau gunakan item index di payload.

### 13. `server/models/Appointment.ts` — Interface type mismatch

**File:** `server/models/Appointment.ts:5-6`
**Masalah:** Interface `patientId: string` dan `doctorId: string`, tapi schema menggunakan `ObjectId`. TypeScript type tidak match.
**Fix:** Ubah interface ke `Schema.Types.ObjectId`.

### 14. `server/models/Billing.ts` — Interface type mismatch

**File:** `server/models/Billing.ts:10`
**Masalah:** Interface `patientId: string`, tapi schema menggunakan `ObjectId`.
**Fix:** Ubah interface ke `Schema.Types.ObjectId`.

### 15. `server/models/Pasien.ts` — Duplikasi field

**File:** `server/models/Pasien.ts:19-42`
**Masalah:** Model punya field duplikat:

- `address` (String) & `alamat` (nested object)
- `notlp` (String) & `telepon` (String)
- `alergi` (String[]) & `allergies` (String[])
- `emergencyContact` (String) & `kontak_darurat` (nested object)
  **Fix:** Pilih salah satu set, hapus yang tidak terpakai, migrasi data.

### 16. `server/models/RekamMedis.ts` — Duplikasi field dokter

**File:** `server/models/RekamMedis.ts:38-42`
**Masalah:**

- `namaPasien` — namanya menyesatkan, ini `ObjectId` (ref Pasien), bukan nama
- `dokter` — `ObjectId` (ref Dokter)
- `dokterId` — juga `ObjectId` (ref Dokter)
- `subjektif.keluhan` — ada juga field flat `keluhan` (tidak di schema, tapi mungkin dipakai query search)
  **Fix:** Gunakan satu referensi (`dokterId`), rename `namaPasien` ke `pasienId` (tapi sudah ada `pasienId` di schema).

---

## 🟡 MEDIUM — Code Quality & Logika

### 17. `server/jobs/queue.ts` — Hanya proses 1 job per call

**File:** `server/jobs/queue.ts:57`
**Masalah:** `findOneAndUpdate` hanya memproses SATU job per pemanggilan. Tidak ada mekanisme batch processing.
**Fix:** Ubah ke loop `while` untuk proses semua job pending, atau setidaknya proses batch 20-50.

### 18. `server/api/auth/[...].ts` — DB fetch setiap request

**File:** `server/api/auth/[...].ts:73`
**Masalah:** Session callback fetch full user dari DB **setiap request API**. Overhead untuk setiap call.
**Fix:** Cache data user di token JWT, hindari DB fetch di session callback.

### 19. `package.json` — FHIR type dependency tidak ada

**Masalah:** Kode menggunakan `import type { fhir4 } from "fhir"` di FHIR mappers, tapi `fhir` tidak ada di dependencies atau devDependencies.
**Fix:** Tambah `@types/fhir` ke devDependencies.

### 20. `pages/pendaftaran/index.vue` — Fetch data tidak pakai response wrapper

**File:** `pages/pendaftaran/index.vue:74`
**Masalah:** `$fetch("/api/pasien")` langsung assign ke `pasienList` tanpa ekstrak `.data`. API return `{ data: [...], meta: {...} }`.
**Fix:** Destructure `.data` dari response.

### 21. `pages/emr/[encounterId].vue` — Fetch encounter tanpa error handling

**File:** `pages/emr/[encounterId].vue:148-150`
**Masalah:** `$fetch` langsung `encounter.value = await ...` tanpa try/catch.
**Fix:** Tambah try/catch dengan error notification.

---

## 🟢 LOW — Optimization & Cleanup

### 22. `server/middleware/auth.ts` — `sendApiError` tidak return dari middleware dengan benar

**File:** `server/middleware/auth.ts:42,49,60`
**Masalah:** `sendApiError` return `ApiResponse<null>` tapi middleware `defineEventHandler` seharusnya throw error atau return response yang menghentikan request. Return value dari helper mungkin tidak menghentikan request handling.
**Verifikasi:** Pastikan response sudah dikirim dan tidak lanjut ke route handler.

### 23. `server/utils/hash.ts` — Salt generation bisa di-improve

**File:** `server/utils/hash.ts:3-7`
**Masalah:** Function `generateHash` membuat salt baru setiap kali. Bcrypt `hash` dengan salt yang sudah di-generate redundant — cukup panggil `bcrypt.hash(data, 10)` langsung.

### 24. `utils/index.ts` — Route definitions punya link broken

**File:** `utils/index.ts:13-43`
**Masalah:** `dashboardRoutes` array punya link `/pasien`, `/doctor`, `/obat`, `/rekam-medis`, `/conversation`, `/settings` yang tidak sesuai dengan struktur pages Nuxt 3 saat ini.
**Fix:** Hapus atau sesuaikan dengan struktur pages aktual.

### 25. File-file tidak terpakai

- `composables/collection.txt` — placeholder
- `plugins/naive-ui.txt` — placeholder
- `pages/patient-record/cal.txt` — placeholder
- `pages/patient-record/appoitment.vue` — typo, duplicate dari `appointment.vue`
- `utils/exportexcel.ts` — komentar/placeholder
  **Fix:** Hapus file tidak terpakai.

---

## 📊 Diagram Alur Data Ideal

```
User Login → Auth (next-auth/JWT)
  ↓
Client Middleware (auth-middleware.ts) → cek role + route access
  ↓
Server Middleware (auth.ts) → cek RBAC per resource + action
  ↓
API Route Handler
  ├── Validasi (Zod schema)
  ├── Create/Read/Update/Delete (MongoDB)
  └── Enqueue FHIR Sync → JobModel
        ↓
Scheduled Task (satusehat-sync.ts) → baca JobModel
        ↓
Job Handler (satusehat.job.ts)
  ├── Fetch data dari MongoDB
  ├── Map ke FHIR format
  ├── Kirim ke SatuSehat API
  └── Update status sync + SyncLog
```

Pastikan alur di atas berjalan penuh tanpa celah:

- ✅ Auth → selalu ada session
- ✅ RBAC → middleware mapping lengkap → 20 resource
- ✅ Validation → Zod schema match dengan model
- ✅ Create/Read → response format konsisten `{ data, meta?, error? }`
- ✅ FHIR Sync → JobModel → Scheduled Task → SatuSehat
- ✅ Retry → failed job di-retry dengan exponential backoff

---

## Checklist Eksekusi

- [ ] 
- [ ] 
- [ ] 
- [ ] 
- [ ] 
- [ ] 
- [ ] 
- [ ] 
- [ ] 
- [ ] 
- [ ] 
- [ ] 
- [ ] 13-14. Fix interface types Appointment & Billing
- [ ] 15-16. Evaluasi duplikasi field model
- [ ] 
- [ ] 
- [ ] 
- [ ] 
- [ ] 
- [ ] 22-25. Cleanup & verifikasi
