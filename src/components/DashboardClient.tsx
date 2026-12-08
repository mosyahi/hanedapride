"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BellRing,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  LogOut,
  Mail,
  MessageCircle,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import type { PurchaseOrder, ReminderLog, SessionUser } from "@/lib/types";

interface Props {
  user: SessionUser;
  initialPOs: PurchaseOrder[];
  initialLogs: ReminderLog[];
  storageMode: "supabase" | "local";
}

type FilterMode = "all" | "outstanding" | "overdue" | "received";

interface POFormState {
  id?: string;
  po_number: string;
  supplier_name: string;
  supplier_email: string;
  supplier_phone: string;
  item_summary: string;
  eta_date: string;
  ri_number: string;
  auto_remind: boolean;
}

function getTodayYMD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getDayDiff(etaDate: string, todayYMD: string): number {
  const a = new Date(`${etaDate}T00:00:00`).getTime();
  const b = new Date(`${todayYMD}T00:00:00`).getTime();
  return Math.round((a - b) / (1000 * 60 * 60 * 24));
}

function formatDateID(ymd: string): string {
  const parts = ymd.split("-");
  if (parts.length !== 3) return ymd;
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
  ];
  const monthIdx = Number(parts[1]) - 1;
  return `${Number(parts[2])} ${months[monthIdx] || parts[1]} ${parts[0]}`;
}

function formatDateTimeID(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function buildWhatsAppUrl(po: PurchaseOrder): string | null {
  if (!po.supplier_phone) return null;
  let cleaned = po.supplier_phone.replace(/[^\d]/g, "");
  if (!cleaned) return null;
  if (cleaned.startsWith("0")) {
    cleaned = `62${cleaned.slice(1)}`;
  }
  const text = `Halo ${po.supplier_name}, izin follow up untuk PO ${po.po_number} (estimasi datang ${formatDateID(
    po.eta_date
  )}). Kira-kira update kedatangannya kapan ya? Terima kasih.`;
  return `https://wa.me/${cleaned}?text=${encodeURIComponent(text)}`;
}

export default function DashboardClient({
  user,
  initialPOs,
  initialLogs,
  storageMode,
}: Props) {
  const router = useRouter();
  const [pos, setPos] = useState<PurchaseOrder[]>(initialPOs);
  const [logs, setLogs] = useState<ReminderLog[]>(initialLogs);
  const [filter, setFilter] = useState<FilterMode>("outstanding");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [checkingAll, setCheckingAll] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "info" | "error";
    text: string;
    mailtoUrl?: string;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [emailPaste, setEmailPaste] = useState("");
  const [form, setForm] = useState<POFormState>({
    po_number: "",
    supplier_name: "",
    supplier_email: "",
    supplier_phone: "",
    item_summary: "",
    eta_date: getTodayYMD(),
    ri_number: "",
    auto_remind: true,
  });

  const todayYMD = getTodayYMD();

  const stats = useMemo(() => {
    let outstanding = 0;
    let overdue = 0;
    let received = 0;
    for (const po of pos) {
      if (po.ri_status === "received") {
        received += 1;
      } else {
        outstanding += 1;
        if (po.eta_date <= todayYMD) {
          overdue += 1;
        }
      }
    }
    return { outstanding, overdue, received };
  }, [pos, todayYMD]);

  const filteredPOs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pos.filter((po) => {
      if (filter === "outstanding" && po.ri_status !== "outstanding") {
        return false;
      }
      if (
        filter === "overdue" &&
        !(po.ri_status === "outstanding" && po.eta_date <= todayYMD)
      ) {
        return false;
      }
      if (filter === "received" && po.ri_status !== "received") {
        return false;
      }
      if (q) {
        const hay = `${po.po_number} ${po.supplier_name} ${po.supplier_email} ${po.item_summary} ${po.ri_number || ""}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [pos, filter, search, todayYMD]);

  async function refreshData() {
    const res = await fetch("/api/pos");
    if (res.status === 401) {
      router.push("/");
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as {
        pos: PurchaseOrder[];
        logs: ReminderLog[];
      };
      setPos(data.pos);
      setLogs(data.logs);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  function openAddModal() {
    setEmailPaste("");
    setForm({
      po_number: "",
      supplier_name: "",
      supplier_email: "",
      supplier_phone: "",
      item_summary: "",
      eta_date: getTodayYMD(),
      ri_number: "",
      auto_remind: true,
    });
    setModalOpen(true);
  }

  function openEditModal(po: PurchaseOrder) {
    setEmailPaste("");
    setForm({
      id: po.id,
      po_number: po.po_number,
      supplier_name: po.supplier_name,
      supplier_email: po.supplier_email,
      supplier_phone: po.supplier_phone || "",
      item_summary: po.item_summary || "",
      eta_date: po.eta_date,
      ri_number: po.ri_number || "",
      auto_remind: po.auto_remind,
    });
    setModalOpen(true);
  }

  function parseFromEmailText() {
    const text = emailPaste.trim();
    if (!text) return;

    const poMatch = text.match(/\b(?:PO[\s#:-]*)?([A-Z]{2,5}\d{5,12}|\d{6,12})\b/i);
    const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    const supplierMatch = text.match(/\b((?:PT|CV)\.?\s+[A-Z0-9 .&-]{2,40})/i);
    const isoDateMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    const dmyDateMatch = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);

    let parsedDate = form.eta_date;
    if (isoDateMatch) {
      parsedDate = isoDateMatch[1];
    } else if (dmyDateMatch) {
      const dd = dmyDateMatch[1].padStart(2, "0");
      const mm = dmyDateMatch[2].padStart(2, "0");
      const yyyy = dmyDateMatch[3];
      parsedDate = `${yyyy}-${mm}-${dd}`;
    }

    setForm((prev) => ({
      ...prev,
      po_number: poMatch ? poMatch[1].toUpperCase() : prev.po_number,
      supplier_email: emailMatch ? emailMatch[0] : prev.supplier_email,
      supplier_name: supplierMatch
        ? supplierMatch[1].trim()
        : prev.supplier_name,
      eta_date: parsedDate,
      item_summary: prev.item_summary || text.slice(0, 140),
    }));
  }

  async function handleSavePO(e: FormEvent) {
    e.preventDefault();
    setSavingForm(true);
    setToast(null);

    try {
      const isEdit = Boolean(form.id);
      const url = isEdit ? `/api/pos/${form.id}` : "/api/pos";
      const method = isEdit ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          po_number: form.po_number,
          supplier_name: form.supplier_name,
          supplier_email: form.supplier_email,
          supplier_phone: form.supplier_phone || null,
          item_summary: form.item_summary,
          eta_date: form.eta_date,
          ri_number: form.ri_number || null,
          auto_remind: form.auto_remind,
        }),
      });

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Gagal menyimpan data PO.",
        });
        setSavingForm(false);
        return;
      }

      setModalOpen(false);
      await refreshData();
      setToast({
        type: "success",
        text: isEdit ? "Data PO berhasil diperbarui." : "PO baru berhasil ditambahkan.",
      });
    } catch {
      setToast({ type: "error", text: "Terjadi kesalahan jaringan." });
    } finally {
      setSavingForm(false);
    }
  }

  async function handleToggleRI(po: PurchaseOrder) {
    setBusyId(po.id);
    setToast(null);
    const nextStatus = po.ri_status === "received" ? "outstanding" : "received";

    try {
      const res = await fetch(`/api/pos/${po.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ri_status: nextStatus }),
      });

      if (res.ok) {
        await refreshData();
        setToast({
          type: "success",
          text:
            nextStatus === "received"
              ? `PO ${po.po_number} ditandai Sudah Input RI.`
              : `PO ${po.po_number} dikembalikan ke Outstanding.`,
        });
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendReminder(po: PurchaseOrder) {
    setBusyId(po.id);
    setToast(null);

    try {
      const res = await fetch(`/api/pos/${po.id}/remind`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        error?: string;
        result?: {
          status: "sent" | "simulated" | "failed";
          message: string;
          mailtoUrl: string;
        };
      };

      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Gagal mengirim pengingat.",
        });
        return;
      }

      await refreshData();
      if (data.result) {
        setToast({
          type:
            data.result.status === "sent"
              ? "success"
              : data.result.status === "simulated"
              ? "info"
              : "error",
          text: data.result.message,
          mailtoUrl:
            data.result.status !== "sent" ? data.result.mailtoUrl : undefined,
        });
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeletePO(po: PurchaseOrder) {
    if (!window.confirm(`Hapus PO ${po.po_number} (${po.supplier_name})?`)) {
      return;
    }
    setBusyId(po.id);
    try {
      const res = await fetch(`/api/pos/${po.id}`, { method: "DELETE" });
      if (res.ok) {
        await refreshData();
        setToast({ type: "info", text: `PO ${po.po_number} dihapus.` });
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunOverdueCheck() {
    setCheckingAll(true);
    setToast(null);
    try {
      const res = await fetch("/api/cron/remind", { method: "POST" });
      const data = (await res.json()) as {
        reminded?: number;
        checked?: number;
        error?: string;
      };
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Gagal menjalankan cek otomatis.",
        });
        return;
      }
      await refreshData();
      setToast({
        type: "success",
        text:
          data.reminded && data.reminded > 0
            ? `Pengingat diproses untuk ${data.reminded} PO outstanding yang jatuh tempo.`
            : "Semua PO jatuh tempo sudah diingatkan atau belum lewat ETA.",
      });
    } finally {
      setCheckingAll(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-14">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <PackageCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold leading-tight text-slate-900">
                POTrack
              </h1>
              <p className="text-[11px] text-slate-500">
                hanedapride &middot;{" "}
                {storageMode === "supabase" ? "Supabase" : "Mode Lokal"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 sm:inline-block">
              Halo, {user.displayName}
            </span>
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-5 px-4 pt-5">
        {/* Toast notification */}
        {toast && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
              toast.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : toast.type === "error"
                ? "border-rose-200 bg-rose-50 text-rose-800"
                : "border-indigo-200 bg-indigo-50 text-indigo-800"
            }`}
          >
            <span>{toast.text}</span>
            <div className="flex items-center gap-2">
              {toast.mailtoUrl && (
                <a
                  href={toast.mailtoUrl}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 font-medium text-white hover:bg-indigo-700"
                >
                  Buka Email <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <button
                onClick={() => setToast(null)}
                className="rounded p-0.5 hover:bg-black/5"
                aria-label="Tutup notifikasi"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Summary Cards */}
        <section className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <button
            onClick={() => setFilter("outstanding")}
            className={`rounded-2xl border p-3.5 text-left transition sm:p-4 ${
              filter === "outstanding"
                ? "border-indigo-300 bg-indigo-50/60 ring-2 ring-indigo-100"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Clock className="h-3.5 w-3.5 text-indigo-600" />
              <span className="truncate">Outstanding</span>
            </div>
            <p className="mt-1.5 text-2xl font-bold text-slate-900">
              {stats.outstanding}
            </p>
            <p className="text-[11px] text-slate-500">Belum input RI</p>
          </button>

          <button
            onClick={() => setFilter("overdue")}
            className={`rounded-2xl border p-3.5 text-left transition sm:p-4 ${
              filter === "overdue"
                ? "border-rose-300 bg-rose-50/70 ring-2 ring-rose-100"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
              <span className="truncate">Perlu Follow-up</span>
            </div>
            <p className="mt-1.5 text-2xl font-bold text-rose-600">
              {stats.overdue}
            </p>
            <p className="text-[11px] text-slate-500">ETA hari ini / lewat</p>
          </button>

          <button
            onClick={() => setFilter("received")}
            className={`rounded-2xl border p-3.5 text-left transition sm:p-4 ${
              filter === "received"
                ? "border-emerald-300 bg-emerald-50/70 ring-2 ring-emerald-100"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              <span className="truncate">Sudah RI</span>
            </div>
            <p className="mt-1.5 text-2xl font-bold text-emerald-600">
              {stats.received}
            </p>
            <p className="text-[11px] text-slate-500">Selesai masuk</p>
          </button>
        </section>

        {/* Actions & Filter Bar */}
        <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["outstanding", "Outstanding"],
                  ["overdue", "Jatuh Tempo"],
                  ["received", "Sudah RI"],
                  ["all", "Semua"],
                ] as [FilterMode, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setFilter(key)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    filter === key
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleRunOverdueCheck}
                disabled={checkingAll}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                title="Cek semua PO outstanding yang lewat ETA dan kirim pengingat"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${checkingAll ? "animate-spin" : ""}`}
                />
                <span className="hidden sm:inline">Cek Pengingat</span>
              </button>

              <button
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Tambah PO
              </button>
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari No. PO, nama supplier, email, atau catatan..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white"
            />
          </div>
        </section>

        {/* PO List */}
        <section className="space-y-3">
          {filteredPOs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                Belum ada data PO di filter ini.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Klik tombol &ldquo;Tambah PO&rdquo; untuk mencatat estimasi kedatangan dari email.
              </p>
            </div>
          ) : (
            filteredPOs.map((po) => {
              const dayDiff = getDayDiff(po.eta_date, todayYMD);
              const isReceived = po.ri_status === "received";
              const isOverdue = !isReceived && dayDiff < 0;
              const isDueToday = !isReceived && dayDiff === 0;
              const waUrl = buildWhatsAppUrl(po);
              const isBusy = busyId === po.id;

              return (
                <article
                  key={po.id}
                  className={`rounded-2xl border bg-white p-4 shadow-xs transition ${
                    isOverdue
                      ? "border-rose-200"
                      : isDueToday
                      ? "border-amber-200"
                      : "border-slate-200"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-900">
                          {po.po_number}
                        </span>

                        {isReceived ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Sudah Input RI
                            {po.ri_number ? ` (${po.ri_number})` : ""}
                          </span>
                        ) : isOverdue ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700">
                            <AlertTriangle className="h-3 w-3" />
                            Telat {Math.abs(dayDiff)} hari &middot; Outstanding
                          </span>
                        ) : isDueToday ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                            <BellRing className="h-3 w-3" />
                            ETA Hari Ini &middot; Outstanding
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700">
                            <Clock className="h-3 w-3" />
                            H-{dayDiff} &middot; Outstanding
                          </span>
                        )}
                      </div>

                      <h2 className="mt-1 text-sm font-semibold text-slate-800">
                        {po.supplier_name}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {po.supplier_email}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openEditModal(po)}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        title="Edit PO"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDeletePO(po)}
                        disabled={isBusy}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        title="Hapus PO"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {po.item_summary && (
                    <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      {po.item_summary}
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                        <Calendar className="h-3.5 w-3.5 text-slate-400" />
                        ETA: {formatDateID(po.eta_date)}
                      </span>
                      {po.last_reminded_at && (
                        <span>
                          Diingatkan: {formatDateTimeID(po.last_reminded_at)} ({po.reminder_count}x)
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isReceived && (
                        <button
                          onClick={() => handleSendReminder(po)}
                          disabled={isBusy}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          {isBusy ? "Mengirim..." : "Kirim Email"}
                        </button>
                      )}

                      {!isReceived && waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WA
                        </a>
                      )}

                      <button
                        onClick={() => handleToggleRI(po)}
                        disabled={isBusy}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                          isReceived
                            ? "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            : "bg-emerald-600 text-white hover:bg-emerald-700"
                        }`}
                      >
                        {isReceived ? (
                          <>
                            <Undo2 className="h-3.5 w-3.5" />
                            Batalkan RI
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Sudah Input RI
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>

        {/* Reminder Logs */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <BellRing className="h-4 w-4 text-indigo-600" />
              Riwayat Email Pengingat
            </h2>
            <span className="text-[11px] text-slate-400">
              Otomatis jalan harian via Vercel Cron
            </span>
          </div>

          {logs.length === 0 ? (
            <p className="text-xs text-slate-500">
              Belum ada email pengingat yang dikirim.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {logs.slice(0, 8).map((log) => (
                <li
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-medium text-slate-800">
                      {log.po_number}
                    </span>{" "}
                    <span className="text-slate-500">
                      &rarr; {log.supplier_email}
                    </span>
                    <p className="text-[11px] text-slate-400">{log.message}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        log.status === "sent"
                          ? "bg-emerald-50 text-emerald-700"
                          : log.status === "simulated"
                          ? "bg-amber-50 text-amber-700"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {log.status === "sent"
                        ? "Terkirim"
                        : log.status === "simulated"
                        ? "Simulasi"
                        : "Gagal"}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {formatDateTimeID(log.sent_at)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[1px] sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                {form.id ? "Edit Data PO" : "Tambah PO dari Email"}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!form.id && (
              <div className="mb-4 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
                <label className="mb-1 flex items-center gap-1 text-xs font-medium text-indigo-800">
                  <Sparkles className="h-3.5 w-3.5" />
                  Tempel cuplikan email supplier (opsional)
                </label>
                <div className="flex gap-2">
                  <textarea
                    rows={2}
                    value={emailPaste}
                    onChange={(e) => setEmailPaste(e.target.value)}
                    placeholder="Contoh: PO HEI20263768 CV. PROHITECH sales@prohitech.co.id estimasi 12/12/2026..."
                    className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={parseFromEmailText}
                    className="shrink-0 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700"
                  >
                    Isi Otomatis
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleSavePO} className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nomor PO *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.po_number}
                    onChange={(e) =>
                      setForm({ ...form, po_number: e.target.value })
                    }
                    placeholder="HEI20263768"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Estimasi Kedatangan (ETA) *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.eta_date}
                    onChange={(e) =>
                      setForm({ ...form, eta_date: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Nama Supplier *
                </label>
                <input
                  type="text"
                  required
                  value={form.supplier_name}
                  onChange={(e) =>
                    setForm({ ...form, supplier_name: e.target.value })
                  }
                  placeholder="CV. PROHITECH"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Email Supplier *
                  </label>
                  <input
                    type="email"
                    required
                    value={form.supplier_email}
                    onChange={(e) =>
                      setForm({ ...form, supplier_email: e.target.value })
                    }
                    placeholder="sales@supplier.co.id"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    No. WhatsApp (Opsional)
                  </label>
                  <input
                    type="text"
                    value={form.supplier_phone}
                    onChange={(e) =>
                      setForm({ ...form, supplier_phone: e.target.value })
                    }
                    placeholder="0812xxxxxxxx"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Barang / Catatan Email
                </label>
                <textarea
                  rows={2}
                  value={form.item_summary}
                  onChange={(e) =>
                    setForm({ ...form, item_summary: e.target.value })
                  }
                  placeholder="Nama barang, qty, atau catatan pengiriman dari email..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              {form.id && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nomor RI (jika sudah input)
                  </label>
                  <input
                    type="text"
                    value={form.ri_number}
                    onChange={(e) =>
                      setForm({ ...form, ri_number: e.target.value })
                    }
                    placeholder="RI-2026-xxxx"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                  />
                </div>
              )}

              <label className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={form.auto_remind}
                  onChange={(e) =>
                    setForm({ ...form, auto_remind: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Otomatis kirim email pengingat jika melewati ETA &amp; belum input RI
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {savingForm ? "Menyimpan..." : "Simpan PO"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
