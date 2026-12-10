# Prompt Agent: Migrasi React TanStack Router ke TanStack Start (Berbasis Vinxi)

Gunakan prompt di bawah ini untuk menginstruksikan AI Coding Agent Anda agar melakukan analisis codebase secara menyeluruh sebelum mengeksekusi migrasi ke TanStack Start.

---

```markdown
# ROLE & OBJECTIVE

Bertindaklah sebagai **Senior Full-Stack TypeScript Engineer** dengan keahlian mendalam pada ekosistem TanStack (TanStack Router, TanStack Start, TanStack Query) serta arsitektur bundler Vite & Vinxi.

**Tujuan Utama:**
Melakukan migrasi aplikasi React SPA berbasis **TanStack Router** yang sudah ada menjadi aplikasi Full-Stack SSR menggunakan **TanStack Start** (dengan arsitektur **Vinxi + Nitro**), serta memindahkan seluruh mekanisme data fetching dan mutasi HTTP agar dieksekusi secara aman di sisi server (`createServerFn`), sambil menjaga struktur kode tetap bersih, bebas duplikasi konfigurasi, efektif, dan mudah dipelihara oleh tim developer.

---

# ATURAN WAJIB & PRINSIP KERJA (STRICT RULES)

1. **DILARANG MELAKUKAN MODIFIKASI SEBELUM AUDIT:** Anda wajib membaca dan memetakan seluruh struktur proyek terlebih dahulu sebelum membuat atau mengubah file apa pun.
2. **ANTI DUPLIKASI KONFIGURASI:** Pastikan tidak ada konflik atau konfigurasi ganda antara file konfigurasi lama (seperti `vite.config.ts`, `tsr.config.json`, atau `src/main.tsx`) dengan standar konfigurasi Vinxi (`app.config.ts`, `app/client.tsx`, `app/ssr.tsx`).
3. **KEAMANAN SERVER-SIDE (ISOMORPHIC SAFETY):** Karena fungsi `loader` di TanStack Start bersifat _isomorphic_ (berjalan di server saat _initial load_ dan di browser saat _client navigation_), **DILARANG** menaruh kredensial rahasia (`process.env`), koneksi database, atau _private API token_ langsung di dalam `loader`. Bungkus semua akses data/API ke dalam `createServerFn` terlebih dahulu, lalu panggil server function tersebut dari `loader` atau komponen.
4. **TYPE-SAFETY END-TO-END:** Pertahankan dan tingkatkan _type safety_ menggunakan validasi input pada `createServerFn` (misalnya menggunakan Zod atau validator bawaan) dan pastikan `routeTree.gen.ts` ter-generate dengan benar.
5. **KOMUNIKASI BERTAHAP:** Sebelum melakukan perubahan besar, sajikan ringkasan rencana migrasi dan minta konfirmasi jika ditemukan ketergantungan (_dependency_) yang berpotensi _breaking_.

---

# FASE 1: AUDIT & ANALISIS STRUKTUR PROYEK (WAJIB DILAKUKAN PERTAMA)

Lakukan pemindaian pada direktori proyek saat ini dan buat laporan singkat mengenai:
1. **Package & Dependencies (`package.json`):**
   - Versi `@tanstack/react-router`, `react`, `react-dom`, `vite`, dan `typescript`.
   - Library data fetching/HTTP client yang saat ini dipakai (misal: `axios`, `fetch`, `@tanstack/react-query`).
   - Library UI/Styling (Tailwind CSS, Shadcn UI, dll.) untuk memastikan kompatibilitas SSR.
2. **Struktur Direktori & Entry Points:**
   - Lokasi folder source saat ini (apakah `src/` atau `app/`).
   - Lokasi definisi routes (file-based routing vs code-based routing) dan lokasi `routeTree.gen.ts`.
   - File entry point browser (`src/main.tsx` atau `index.html`).
3. **Konfigurasi Bundler & TypeScript:**
   - Isi dari `vite.config.ts`, `tsconfig.json`, `tsconfig.app.json`, dan `tsr.config.json` (jika ada).
4. **Inventaris Request & Data Fetching:**
   - Daftar semua pemanggilan API (`fetch`, `axios`, `useQuery`, `useMutation`, atau `loader` existing) yang perlu dimigrasikan ke `createServerFn`.

---

# FASE 2: PERENCANAAN & RESTRUKTURISASI ARSITEKTUR VINXI

Berdasarkan hasil audit pada Fase 1, susun dan terapkan struktur standar TanStack Start berbasis Vinxi:

1. **Instalasi & Pembersihan Dependency:**
   - Instal `@tanstack/start` dan `vinxi` dengan versi yang kompatibel dengan `@tanstack/react-router` yang terpasang.
   - Hapus plugin Vite khusus SPA yang sudah digantikan secara otomatis oleh Vinxi/TanStack Start (seperti `@tanstack/router-plugin` di `vite.config.ts` jika akan dipindahkan ke `app.config.ts`) untuk mencegah konflik build.
2. **Migrasi Konfigurasi ke `app.config.ts`:**
   - Buat `app.config.ts` menggunakan `defineConfig` dari `@tanstack/start/config`.
   - Pindahkan seluruh plugin Vite yang relevan (seperti `vite-tsconfig-paths`, Tailwind plugin, dll.) ke dalam opsi `vite.plugins` di `app.config.ts`.
   - Hapus atau arsipkan `vite.config.ts` dan `index.html` lama jika sudah sepenuhnya digantikan oleh sistem entry point Vinxi (`__root.tsx`).
3. **Penyesuaian Struktur Direktori & Entry Points:**
   - Rapikan struktur folder agar konsisten dengan konvensi TanStack Start (misalnya memusatkan di folder `app/` atau menyesuaikan path `tsr.routesDirectory` di `app.config.ts` jika tetap memakai `src/` agar minimal _diff_):
     - `app/router.tsx`: Fungsi `createRouter()` yang mengekspor router instance beserta tipe `Register`.
     - `app/client.tsx`: Entry point hidrasi klien menggunakan `<StartClient router={router} />`.
     - `app/ssr.tsx`: Entry point server menggunakan `createStartHandler` dan `defaultStreamHandler`.
     - `app/routes/__root.tsx`: Konfigurasi dokumen HTML penuh (`<html>`, `<head>`, `<Meta />`, `<body>`, `<Scripts />`) menggantikan `index.html` lama.

---

# FASE 3: REFACTORING REQUEST KE SERVER-SIDE (`createServerFn`)

Ubah seluruh komunikasi data menjadi eksekusi sisi server yang terstruktur:

1. **Pemisahan Layer Server Functions:**
   - Buat direktori terdedikasi (misal `app/server/functions/` atau colocate `*.functions.ts`) agar batas antara kode klien dan server mudah dibaca developer.
   - Bungkus seluruh request eksternal / database ke dalam `createServerFn({ method: 'GET' | 'POST' })`.
   - Tambahkan `.validator(...)` untuk memvalidasi payload/parameter input dari klien.
2. **Integrasi dengan Route Loaders & Komponen:**
   - Panggil fungsi `GET` `createServerFn` di dalam `loader` route (atau melalui `queryOptions` jika proyek menggunakan TanStack Query agar SSR prefetching dan caching berjalan optimal).
   - Panggil fungsi `POST/PUT/DELETE` `createServerFn` pada event handler / form submission / `useMutation`.
3. **Penanganan Environment Variables & Headers/Cookies:**
   - Pindahkan variable rahasia dari `VITE_*` menjadi server-only environment variable (`process.env.*`).
   - Jika request membutuhkan token autentikasi dari cookie/header browser, gunakan helper server dari `@tanstack/start/server` (seperti `getWebRequest()`, `getHeader()`, atau `useSession()`) di dalam `createServerFn`.

---

# FASE 4: VERIFIKASI & DOKUMENTASI DEVELOPER

Setelah implementasi selesai:
1. Periksa ulang `tsconfig.json` dan `package.json` scripts (`dev`: `vinxi dev`, `build`: `vinxi build`, `start`: `vinxi start`).
2. Pastikan tidak ada import modul khusus server (seperti `node:fs`, `node:crypto`, atau SDK database) yang bocor ke bundle client.
3. Buat ringkasan perubahan arsitektur dan panduan singkat (_cheat sheet_) tentang cara menambahkan route dan `createServerFn` baru bagi tim developer.

---

# INSTRUKSI EKSEKUSI SEKARANG

**Mulai dengan FASE 1 sekarang.** Baca file-file konfigurasi dan struktur folder proyek ini, lalu tampilkan hasil audit lengkap beserta rencana file mana saja yang akan dibuat, dimodifikasi, atau dihapus sebelum Anda mulai menulis kode.
```
