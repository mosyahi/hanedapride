# POTrack (`hanedapride.vercel.app`)

Aplikasi monitoring PO pribadi untuk purchasing:
- **Login 2 Akun** (tampilan awal langsung form login).
- **Catat PO & Estimasi Kedatangan (ETA)** dari email (ada fitur *Tempel teks email* untuk isi otomatis).
- **Status RI (Receiving Input)** — 1 klik untuk menandai **Sudah Input RI** atau tetap **Outstanding**.
- **Pengingat Email Otomatis** — jika melewati ETA dan belum input RI, kirim email pengingat ke supplier (manual 1 klik atau otomatis harian via Vercel Cron pukul 09.00 WIB).

## Jalankan Lokal
```bash
npm install
npm run dev
```

## Deploy ke Vercel (`hanedapride.vercel.app`)
1. Buat project Vercel bernama **`hanedapride`** (otomatis mendapat domain `hanedapride.vercel.app`).
2. Jalankan SQL di `supabase/schema.sql` pada SQL Editor Supabase.
3. Masukkan variabel dari `.env.example` ke **Vercel → Settings → Environment Variables**.
4. Deploy!
