-- POTrack (hanedapride.vercel.app)
-- Jalankan SQL ini di Supabase SQL Editor

create extension if not exists pgcrypto;

create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_number text not null,
  supplier_name text not null,
  supplier_email text not null,
  supplier_phone text,
  item_summary text not null default '',
  eta_date date not null,
  po_date date,
  total_amount bigint not null default 0,
  items jsonb not null default '[]'::jsonb,
  ri_status text not null default 'outstanding'
    check (ri_status in ('outstanding', 'received')),
  ri_number text,
  ri_input_at timestamptz,
  last_reminded_at timestamptz,
  reminder_count integer not null default 0,
  auto_remind boolean not null default true,
  created_by text not null default 'chagiya',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_purchase_orders_status_eta
  on public.purchase_orders (ri_status, eta_date);

create index if not exists idx_purchase_orders_po_number
  on public.purchase_orders (po_number);

create table if not exists public.reminder_logs (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  po_number text not null,
  supplier_name text not null,
  supplier_email text not null,
  status text not null check (status in ('sent', 'simulated', 'failed')),
  trigger_type text not null check (trigger_type in ('manual', 'cron')),
  message text not null default '',
  sent_at timestamptz not null default now()
);

create index if not exists idx_reminder_logs_po_id
  on public.reminder_logs (po_id);

create index if not exists idx_reminder_logs_sent_at
  on public.reminder_logs (sent_at desc);

alter table public.purchase_orders enable row level security;
alter table public.reminder_logs enable row level security;

-- Akses dilakukan dari Next.js server menggunakan SUPABASE_SERVICE_ROLE_KEY
-- sehingga klien publik (anon) tidak bisa membaca/menulis data pribadi.
