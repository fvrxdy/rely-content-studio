# 📅 AI Content Planner — Project Brief & Development Prompt

> **Project:** Mini Project Magang — Rely Consulting Group  
> **Role:** Digital Marketing & IT Intern  
> **Tech Stack:** React, Node.js, Tailwind CSS, Supabase, Meta Graph API

---

## 🎯 Project Overview

Bangun sebuah **web aplikasi Content Planner** yang memungkinkan pengguna untuk:
- Membuat & menyusun konten Instagram (Feed / Reels)
- Menjadwalkan tanggal dan jam upload secara otomatis
- Mengelola caption, hashtag, dan detail slide
- Melihat kalender konten secara visual
- Mengintegrasikan dengan Instagram melalui Meta Graph API

---

## 🧩 Core Features

### 1. Authentication
- Login/Register pengguna
- Koneksi akun Instagram Business via OAuth (Meta)

### 2. Content Creator Form
Pengguna mengisi form dengan detail konten:
- **Tipe konten:** Feed / Reels
- **Jumlah slide:** Input angka (untuk carousel/feed multi-slide)
- **Upload media:** Gambar/video per slide
- **Caption/Komentar:** Textarea untuk caption utama
- **Hashtag:** Input tag yang bisa ditambah satu per satu
- **First Comment:** Opsional — teks untuk komentar pertama otomatis

### 3. Scheduler / Penjadwalan
- Pilih **tanggal** upload (date picker)
- Pilih **jam** upload (time picker, timezone WIB/WITA/WIT)
- Sistem queue otomatis yang akan publish ke Instagram sesuai jadwal

### 4. Content Dashboard
- Tampilan **list** semua konten yang sudah dijadwalkan
- Filter berdasarkan status: `Draft` / `Scheduled` / `Published` / `Failed`
- Aksi: Edit, Hapus, Publish Manual

### 5. Calendar View
- Visualisasi kalender bulanan
- Setiap konten terjadwal ditampilkan sebagai "event" di tanggal yang dipilih
- Klik event untuk melihat detail atau edit

### 6. Auto-publish Engine (Backend)
- Cron job berjalan setiap menit untuk cek konten yang sudah saatnya publish
- Memanggil **Meta Graph API** untuk:
  - Upload media (foto/video)
  - Publish ke Instagram
  - Post first comment jika ada

---

## 🛠️ Tech Stack

| Layer | Teknologi | Keterangan |
|---|---|---|
| **Frontend** | React + Vite | UI utama |
| **Styling** | Tailwind CSS | Utility-first CSS |
| **UI Components** | shadcn/ui | Component library |
| **State Management** | Zustand / Context API | Global state |
| **Backend** | Node.js + Express | REST API & scheduler |
| **Database** | Supabase (PostgreSQL) | Data storage, auth, storage bucket |
| **Scheduler** | node-cron / BullMQ | Job queue untuk auto-publish |
| **Instagram API** | Meta Graph API | Publish konten ke Instagram |
| **Deployment** | Vercel (FE) + Railway (BE) | Hosting gratis |

---

## 📁 Struktur Folder

```
content-planner/
├── frontend/                  # React App
│   ├── src/
│   │   ├── components/
│   │   │   ├── ContentForm/   # Form buat konten baru
│   │   │   ├── Calendar/      # Kalender view
│   │   │   ├── Dashboard/     # List semua konten
│   │   │   └── Navbar/
│   │   ├── pages/
│   │   │   ├── Home.jsx
│   │   │   ├── Create.jsx
│   │   │   ├── Schedule.jsx
│   │   │   └── Settings.jsx
│   │   ├── store/             # Zustand stores
│   │   ├── lib/               # API helpers, utils
│   │   └── App.jsx
│   └── package.json
│
├── backend/                   # Node.js API
│   ├── routes/
│   │   ├── auth.js
│   │   ├── content.js
│   │   └── instagram.js
│   ├── services/
│   │   ├── instagramService.js  # Meta Graph API calls
│   │   └── schedulerService.js  # Cron job logic
│   ├── middleware/
│   └── index.js
│
└── README.md
```

---

## 🔌 Meta Graph API — Cara Kerja

> ⚠️ **Syarat wajib:** Akun Instagram harus bertype **Business atau Creator** dan terhubung ke **Facebook Page**.

### Flow Publish Konten:

```
1. Upload media ke IG Container
   POST /v19.0/{ig-user-id}/media
   → Dapat: creation_id

2. Tunggu container selesai diproses
   GET /v19.0/{creation_id}?fields=status_code
   → Tunggu status = FINISHED

3. Publish container
   POST /v19.0/{ig-user-id}/media_publish
   → Dapat: media_id (post sudah live!)

4. (Opsional) Post first comment
   POST /v19.0/{media_id}/comments
```

### Scopes OAuth yang dibutuhkan:
```
instagram_basic
instagram_content_publish
instagram_manage_comments
pages_read_engagement
```

---

## 🗄️ Database Schema (Supabase)

```sql
-- Tabel users (dihandle Supabase Auth)

-- Tabel posts
CREATE TABLE posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id),
  type TEXT CHECK (type IN ('feed', 'reels')),
  caption TEXT,
  hashtags TEXT[],
  first_comment TEXT,
  slide_count INTEGER DEFAULT 1,
  media_urls TEXT[],        -- URL dari Supabase Storage
  scheduled_at TIMESTAMPTZ,
  status TEXT DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'published', 'failed')),
  ig_media_id TEXT,         -- ID dari Instagram setelah published
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Tabel instagram_accounts
CREATE TABLE instagram_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id),
  ig_user_id TEXT NOT NULL,
  access_token TEXT NOT NULL,   -- long-lived token
  token_expires_at TIMESTAMPTZ,
  username TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

---

## 🖥️ UI/UX Pages

### `/create` — Buat Konten Baru
```
┌─────────────────────────────────────────┐
│ Buat Konten Baru                        │
├─────────────────────────────────────────┤
│ Tipe: [Feed] [Reels]                    │
│                                         │
│ Upload Media:                           │
│ ┌──────┐ ┌──────┐ ┌──────┐ [+ Tambah]  │
│ │Slide1│ │Slide2│ │Slide3│             │
│ └──────┘ └──────┘ └──────┘             │
│                                         │
│ Caption:                                │
│ ┌─────────────────────────────────────┐ │
│ │ Tulis caption di sini...           │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ Hashtag: [#digitalmarketing] [+]        │
│                                         │
│ First Comment (opsional):               │
│ ┌─────────────────────────────────────┐ │
│ │ Tulis komentar pertama...          │ │
│ └─────────────────────────────────────┘ │
│                                         │
│ Jadwal Upload:                          │
│ Tanggal: [25/06/2025] Jam: [09:00] WIB  │
│                                         │
│         [Simpan Draft] [Jadwalkan]      │
└─────────────────────────────────────────┘
```

### `/schedule` — Kalender View
```
┌─────────────────────────────────────────┐
│ ← Juni 2025 →                           │
├────┬────┬────┬────┬────┬────┬───────────┤
│ Sen│ Sel│ Rab│ Kam│ Jum│ Sab│ Min       │
├────┼────┼────┼────┼────┼────┼───────────┤
│    │    │    │ 5  │ 6  │ 7  │ 8         │
│    │    │    │[📷]│    │[🎥]│           │
├────┼────┼────┼────┼────┼────┼───────────┤
│ 9  │ 10 │ 11 │ 12 │ 13 │ 14 │ 15        │
└────┴────┴────┴────┴────┴────┴───────────┘
```

---

## ✅ Development Checklist

### Phase 1 — Setup & Auth
- [ ] Init React + Vite project
- [ ] Setup Tailwind CSS + shadcn/ui
- [ ] Setup Supabase project (auth, database, storage)
- [ ] Buat halaman Login / Register
- [ ] Buat layout dasar (Navbar, Sidebar)

### Phase 2 — Content Management
- [ ] Buat form input konten (`/create`)
- [ ] Implementasi upload media ke Supabase Storage
- [ ] Buat dashboard list konten (`/dashboard`)
- [ ] Filter & search konten berdasarkan status

### Phase 3 — Scheduling
- [ ] Tambahkan date & time picker di form
- [ ] Simpan jadwal ke database
- [ ] Buat tampilan kalender (`/schedule`)

### Phase 4 — Instagram Integration
- [ ] Setup Meta Developer App
- [ ] Implementasi OAuth login Instagram
- [ ] Simpan access token ke database
- [ ] Buat service untuk upload & publish via Graph API

### Phase 5 — Auto-publish Engine
- [ ] Setup backend Node.js + Express
- [ ] Buat cron job dengan node-cron (cek setiap menit)
- [ ] Integrasikan dengan Instagram service
- [ ] Handle error & retry logic
- [ ] Update status post di database

### Phase 6 — Polish & Deploy
- [ ] Notifikasi in-app (berhasil/gagal publish)
- [ ] Responsive mobile design
- [ ] Deploy frontend ke Vercel
- [ ] Deploy backend ke Railway
- [ ] Testing end-to-end

---

## 🚨 Catatan Penting

1. **Akun Instagram harus Business/Creator** — tidak bisa auto-post ke akun personal via API resmi
2. **Access token expire** — perlu implementasi token refresh (long-lived token berlaku 60 hari)
3. **Rate limit Meta API** — maksimal 200 post per user per hari
4. **Video untuk Reels** — format MP4, minimum 3 detik, maksimal 15 menit
5. **Keamanan token** — jangan simpan access token di frontend, selalu di backend/database yang aman

---

## 📚 Referensi

- [Meta Graph API Docs](https://developers.facebook.com/docs/instagram-api)
- [Instagram Content Publishing](https://developers.facebook.com/docs/instagram-api/guides/content-publishing)
- [Supabase Docs](https://supabase.com/docs)
- [shadcn/ui Components](https://ui.shadcn.com)
- [React + Vite Setup](https://vitejs.dev/guide/)
- [node-cron Docs](https://github.com/node-cron/node-cron)

---

*Dibuat untuk keperluan Mini Project Magang — Rely Consulting Group*  
*Digital Marketing & IT Division*
