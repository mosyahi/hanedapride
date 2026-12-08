import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PurchaseOrder, ReminderLog, RIStatus } from "./types";

interface LocalStore {
  purchase_orders: PurchaseOrder[];
  reminder_logs: ReminderLog[];
}

export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonWithSecret =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY && process.env.POTRACK_DB_SECRET;
  return Boolean(url && (serviceKey || anonWithSecret));
}

function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (serviceKey) {
    return createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  return createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        "x-potrack-secret": process.env.POTRACK_DB_SECRET!,
      },
    },
  });
}

function getLocalStorePath(): string {
  if (process.env.VERCEL) {
    return path.join("/tmp", "potrack-data.json");
  }
  return path.join(process.cwd(), "data", "potrack.json");
}

function formatDateOffset(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function getInitialSeed(): LocalStore {
  const now = new Date().toISOString();
  return {
    purchase_orders: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        po_number: "HEI20263768",
        supplier_name: "CV. PROHITECH",
        supplier_email: "sales@prohitech.co.id",
        supplier_phone: "6281234567890",
        item_summary: "Sparepart mesin produksi (konfirmasi email supplier)",
        eta_date: formatDateOffset(-1),
        ri_status: "outstanding",
        ri_number: null,
        ri_input_at: null,
        last_reminded_at: null,
        reminder_count: 0,
        auto_remind: true,
        created_by: "chagiya",
        created_at: now,
        updated_at: now,
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        po_number: "HEI20263775",
        supplier_name: "PT. SINAR MAKMUR JAYA",
        supplier_email: "order@sinarmakmur.co.id",
        supplier_phone: "6281298765432",
        item_summary: "Packaging box & lakban 200 pcs",
        eta_date: formatDateOffset(0),
        ri_status: "outstanding",
        ri_number: null,
        ri_input_at: null,
        last_reminded_at: null,
        reminder_count: 0,
        auto_remind: true,
        created_by: "chagiya",
        created_at: now,
        updated_at: now,
      },
      {
        id: "33333333-3333-4333-8333-333333333333",
        po_number: "HEI20263751",
        supplier_name: "CV. KARYA TEKNIK",
        supplier_email: "admin@karyateknik.id",
        supplier_phone: null,
        item_summary: "Bearing & belt conveyor",
        eta_date: formatDateOffset(-3),
        ri_status: "received",
        ri_number: "RI-2026-0891",
        ri_input_at: now,
        last_reminded_at: null,
        reminder_count: 1,
        auto_remind: false,
        created_by: "chagiya",
        created_at: now,
        updated_at: now,
      },
    ],
    reminder_logs: [],
  };
}

async function readLocalStore(): Promise<LocalStore> {
  const filePath = getLocalStorePath();
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as LocalStore;
  } catch {
    const seed = getInitialSeed();
    await writeLocalStore(seed);
    return seed;
  }
}

async function writeLocalStore(store: LocalStore): Promise<void> {
  const filePath = getLocalStorePath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(store, null, 2), "utf8");
}

export async function listPurchaseOrders(): Promise<PurchaseOrder[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("purchase_orders")
      .select("*")
      .order("eta_date", { ascending: true });

    if (error) throw new Error(error.message);
    return (data || []) as PurchaseOrder[];
  }

  const store = await readLocalStore();
  return [...store.purchase_orders].sort((a, b) =>
    a.eta_date.localeCompare(b.eta_date)
  );
}

export async function getPurchaseOrderById(
  id: string
): Promise<PurchaseOrder | null> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("purchase_orders")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return (data as PurchaseOrder) || null;
  }

  const store = await readLocalStore();
  return store.purchase_orders.find((po) => po.id === id) || null;
}

export interface CreatePOInput {
  po_number: string;
  supplier_name: string;
  supplier_email: string;
  supplier_phone?: string | null;
  item_summary?: string;
  eta_date: string;
  auto_remind?: boolean;
  created_by: string;
}

export async function createPurchaseOrder(
  input: CreatePOInput
): Promise<PurchaseOrder> {
  const now = new Date().toISOString();
  const newPO: PurchaseOrder = {
    id: crypto.randomUUID(),
    po_number: input.po_number.trim(),
    supplier_name: input.supplier_name.trim(),
    supplier_email: input.supplier_email.trim(),
    supplier_phone: input.supplier_phone?.trim() || null,
    item_summary: input.item_summary?.trim() || "",
    eta_date: input.eta_date,
    ri_status: "outstanding",
    ri_number: null,
    ri_input_at: null,
    last_reminded_at: null,
    reminder_count: 0,
    auto_remind: input.auto_remind ?? true,
    created_by: input.created_by,
    created_at: now,
    updated_at: now,
  };

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("purchase_orders")
      .insert(newPO)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data as PurchaseOrder;
  }

  const store = await readLocalStore();
  store.purchase_orders.unshift(newPO);
  await writeLocalStore(store);
  return newPO;
}

export interface UpdatePOInput {
  po_number?: string;
  supplier_name?: string;
  supplier_email?: string;
  supplier_phone?: string | null;
  item_summary?: string;
  eta_date?: string;
  ri_status?: RIStatus;
  ri_number?: string | null;
  auto_remind?: boolean;
  last_reminded_at?: string | null;
  reminder_count?: number;
}

export async function updatePurchaseOrder(
  id: string,
  patch: UpdatePOInput
): Promise<PurchaseOrder | null> {
  const now = new Date().toISOString();
  const existing = await getPurchaseOrderById(id);
  if (!existing) return null;

  const ri_input_at =
    patch.ri_status === "received"
      ? existing.ri_input_at || now
      : patch.ri_status === "outstanding"
      ? null
      : existing.ri_input_at;

  const updated: PurchaseOrder = {
    ...existing,
    ...patch,
    ri_input_at,
    updated_at: now,
  };

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("purchase_orders")
      .update({
        po_number: updated.po_number,
        supplier_name: updated.supplier_name,
        supplier_email: updated.supplier_email,
        supplier_phone: updated.supplier_phone,
        item_summary: updated.item_summary,
        eta_date: updated.eta_date,
        ri_status: updated.ri_status,
        ri_number: updated.ri_number,
        ri_input_at: updated.ri_input_at,
        auto_remind: updated.auto_remind,
        last_reminded_at: updated.last_reminded_at,
        reminder_count: updated.reminder_count,
        updated_at: updated.updated_at,
      })
      .eq("id", id)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data as PurchaseOrder;
  }

  const store = await readLocalStore();
  const idx = store.purchase_orders.findIndex((po) => po.id === id);
  if (idx === -1) return null;
  store.purchase_orders[idx] = updated;
  await writeLocalStore(store);
  return updated;
}

export async function deletePurchaseOrder(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("purchase_orders")
      .delete()
      .eq("id", id);

    if (error) throw new Error(error.message);
    return true;
  }

  const store = await readLocalStore();
  const prevLen = store.purchase_orders.length;
  store.purchase_orders = store.purchase_orders.filter((po) => po.id !== id);
  if (store.purchase_orders.length === prevLen) return false;
  await writeLocalStore(store);
  return true;
}

export async function listReminderLogs(limit = 20): Promise<ReminderLog[]> {
  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("reminder_logs")
      .select("*")
      .order("sent_at", { ascending: false })
      .limit(limit);

    if (error) throw new Error(error.message);
    return (data || []) as ReminderLog[];
  }

  const store = await readLocalStore();
  return store.reminder_logs.slice(0, limit);
}

export async function addReminderLog(
  log: Omit<ReminderLog, "id" | "sent_at">
): Promise<ReminderLog> {
  const entry: ReminderLog = {
    ...log,
    id: crypto.randomUUID(),
    sent_at: new Date().toISOString(),
  };

  if (isSupabaseConfigured()) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("reminder_logs")
      .insert(entry)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return data as ReminderLog;
  }

  const store = await readLocalStore();
  store.reminder_logs.unshift(entry);
  store.reminder_logs = store.reminder_logs.slice(0, 100);
  await writeLocalStore(store);
  return entry;
}
