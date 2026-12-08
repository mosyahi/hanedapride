"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BellRing,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Database,
  Edit3,
  ExternalLink,
  FileText,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  Settings,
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
  emailConfigured: boolean;
  notifyEmail: string | null;
}

type NavTab = "overview" | "pos" | "suppliers" | "reminders" | "settings";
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
  emailConfigured,
  notifyEmail,
}: Props) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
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
    return { total: pos.length, outstanding, overdue, received };
  }, [pos, todayYMD]);

  const urgentPOs = useMemo(
    () =>
      pos.filter(
        (po) => po.ri_status === "outstanding" && po.eta_date <= todayYMD
      ),
    [pos, todayYMD]
  );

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
        const hay =
          `${po.po_number} ${po.supplier_name} ${po.supplier_email} ${po.item_summary} ${po.ri_number || ""}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [pos, filter, search, todayYMD]);

  const suppliers = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        email: string;
        phone: string | null;
        totalPO: number;
        outstandingPO: number;
        overduePO: number;
      }
    >();
    for (const po of pos) {
      const key = po.supplier_name.trim().toLowerCase();
      const existing = map.get(key);
      const isOut = po.ri_status === "outstanding";
      const isOver = isOut && po.eta_date <= todayYMD;
      if (existing) {
        existing.totalPO += 1;
        if (isOut) existing.outstandingPO += 1;
        if (isOver) existing.overduePO += 1;
        if (!existing.phone && po.supplier_phone) {
          existing.phone = po.supplier_phone;
        }
      } else {
        map.set(key, {
          name: po.supplier_name,
          email: po.supplier_email,
          phone: po.supplier_phone,
          totalPO: 1,
          outstandingPO: isOut ? 1 : 0,
          overduePO: isOver ? 1 : 0,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.outstandingPO - a.outstandingPO
    );
  }, [pos, todayYMD]);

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

    const poMatch = text.match(
      /\b(?:PO[\s#:-]*)?([A-Z]{2,5}\d{5,12}|\d{6,12})\b/i
    );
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
        text: isEdit
          ? "Data PO berhasil diperbarui."
          : "PO baru berhasil ditambahkan.",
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
      } else {
        const data = (await res.json()) as { error?: string };
        setToast({
          type: "error",
          text: data.error || "Gagal mengubah status RI.",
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

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: "overview", label: "Dashboard", icon: LayoutDashboard },
    {
      id: "pos",
      label: "Daftar PO",
      icon: FileText,
      badge: stats.outstanding > 0 ? stats.outstanding : undefined,
    },
    { id: "suppliers", label: "Supplier", icon: Building2 },
    {
      id: "reminders",
      label: "Pengingat Email",
      icon: Mail,
      badge: stats.overdue > 0 ? stats.overdue : undefined,
    },
    { id: "settings", label: "Pengaturan", icon: Settings },
  ];

  const pageTitles: Record<NavTab, { title: string; subtitle: string }> = {
    overview: {
      title: "Dashboard",
      subtitle: "Ringkasan PO outstanding, jadwal ETA, dan pengingat otomatis.",
    },
    pos: {
      title: "Daftar Purchase Order",
      subtitle: "Kelola status Receiving Input (RI) dan estimasi kedatangan.",
    },
    suppliers: {
      title: "Direktori Supplier",
      subtitle: "Kontak email, WhatsApp, dan rekap PO per supplier.",
    },
    reminders: {
      title: "Pengingat Email Otomatis",
      subtitle: "Riwayat pengiriman email dan template follow-up ke supplier.",
    },
    settings: {
      title: "Pengaturan & Integrasi",
      subtitle: "Status koneksi Supabase, email otomatis, dan akun terdaftar.",
    },
  };

  function renderStatusBadge(po: PurchaseOrder) {
    const dayDiff = getDayDiff(po.eta_date, todayYMD);
    const isReceived = po.ri_status === "received";
    const isOverdue = !isReceived && dayDiff < 0;
    const isDueToday = !isReceived && dayDiff === 0;

    if (isReceived) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
          <CheckCircle2 className="h-3 w-3" />
          Sudah RI{po.ri_number ? ` · ${po.ri_number}` : ""}
        </span>
      );
    }
    if (isOverdue) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
          <AlertTriangle className="h-3 w-3" />
          Telat {Math.abs(dayDiff)} hari
        </span>
      );
    }
    if (isDueToday) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
          <BellRing className="h-3 w-3" />
          ETA Hari Ini
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200">
        <Clock className="h-3 w-3" />
        Outstanding (H-{dayDiff})
      </span>
    );
  }

  return (
    <div className="flex min-h-screen bg-slate-100/80 text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-slate-950 text-slate-200 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Brand */}
        <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-sm">
              <PackageCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold tracking-tight text-white">
                POTrack
              </p>
              <p className="text-[11px] text-slate-400">hanedapride</p>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 px-3 py-4">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Menu Utama
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-900 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      isActive
                        ? "bg-white/20 text-white"
                        : item.id === "reminders"
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* System status mini box */}
        <div className="mx-3 mb-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-[11px]">
          <div className="flex items-center justify-between text-slate-400">
            <span>Database</span>
            <span
              className={`font-medium ${
                storageMode === "supabase"
                  ? "text-emerald-400"
                  : "text-amber-400"
              }`}
            >
              {storageMode === "supabase" ? "Supabase" : "Lokal"}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-slate-400">
            <span>Email Auto</span>
            <span
              className={`font-medium ${
                emailConfigured ? "text-emerald-400" : "text-amber-400"
              }`}
            >
              {emailConfigured ? "Aktif" : "Simulasi"}
            </span>
          </div>
        </div>

        {/* User Footer */}
        <div className="border-t border-slate-800/80 p-3">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/80 px-3 py-2.5">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-500/20 text-xs font-semibold text-indigo-300">
                {user.displayName.slice(0, 2).toUpperCase()}
              </div>
              <div className="truncate">
                <p className="truncate text-xs font-semibold text-white">
                  {user.displayName}
                </p>
                <p className="truncate text-[11px] text-slate-400">
                  {user.role}
                </p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-rose-400"
              title="Keluar"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-semibold text-slate-900 sm:text-lg">
                {pageTitles[activeTab].title}
              </h1>
              <p className="hidden text-xs text-slate-500 sm:block">
                {pageTitles[activeTab].subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleRunOverdueCheck}
              disabled={checkingAll}
              className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 sm:inline-flex"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${checkingAll ? "animate-spin" : ""}`}
              />
              Cek Pengingat
            </button>
            <button
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Tambah PO
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 p-4 sm:p-6">
          {/* Setup Alert if not connected */}
          {(storageMode === "local" || !emailConfigured) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  {storageMode === "local" && !emailConfigured
                    ? "Supabase & Email Otomatis (Resend) belum dihubungkan. Saat ini berjalan dalam mode demo."
                    : storageMode === "local"
                    ? "Supabase belum dihubungkan — data masih tersimpan sementara di server."
                    : "Email Otomatis (Resend) belum aktif — pengiriman pengingat masih mode simulasi."}
                </span>
              </div>
              <button
                onClick={() => setActiveTab("settings")}
                className="rounded-lg bg-amber-600 px-3 py-1 font-medium text-white hover:bg-amber-700"
              >
                Lihat Setup
              </button>
            </div>
          )}

          {/* Toast */}
          {toast && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs ${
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
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* TAB 1: OVERVIEW / DASHBOARD */}
          {activeTab === "overview" && (
            <div className="space-y-5">
              {/* KPI Grid */}
              <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">
                      Total PO
                    </span>
                    <div className="rounded-lg bg-slate-100 p-2 text-slate-600">
                      <FileText className="h-4 w-4" />
                    </div>
                  </div>
                  <p className="mt-3 text-2xl font-bold text-slate-900">
                    {stats.total}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Semua PO tercatat
                  </p>
                </div>

                <button
                  onClick={() => {
                    setFilter("outstanding");
                    setActiveTab("pos");
                  }}
                  className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-2xs transition hover:border-indigo-300"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">
                      Outstanding
                    </span>
                    <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
                      <Clock className="h-4 w-4" />
                    </div>
                  </div>
                  <p className="mt-3 text-2xl font-bold text-indigo-600">
                    {stats.outstanding}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Belum input RI
                  </p>
                </button>

                <button
                  onClick={() => {
                    setFilter("overdue");
                    setActiveTab("pos");
                  }}
                  className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-2xs transition hover:border-rose-300"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">
                      Perlu Follow-up
                    </span>
                    <div className="rounded-lg bg-rose-50 p-2 text-rose-600">
                      <AlertTriangle className="h-4 w-4" />
                    </div>
                  </div>
                  <p className="mt-3 text-2xl font-bold text-rose-600">
                    {stats.overdue}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Lewat / ETA hari ini
                  </p>
                </button>

                <button
                  onClick={() => {
                    setFilter("received");
                    setActiveTab("pos");
                  }}
                  className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-2xs transition hover:border-emerald-300"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">
                      Sudah Input RI
                    </span>
                    <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
                      <CheckCircle2 className="h-4 w-4" />
                    </div>
                  </div>
                  <p className="mt-3 text-2xl font-bold text-emerald-600">
                    {stats.received}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Selesai diterima
                  </p>
                </button>
              </section>

              {/* Two Column Overview */}
              <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                {/* Urgent PO List */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-2">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Prioritas Follow-up Hari Ini
                      </h2>
                      <p className="text-xs text-slate-500">
                        PO yang sudah jatuh tempo ETA tapi belum input RI
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setFilter("overdue");
                        setActiveTab("pos");
                      }}
                      className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                    >
                      Lihat semua &rarr;
                    </button>
                  </div>

                  {urgentPOs.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
                      Semua aman! Tidak ada PO outstanding yang melewati ETA hari ini.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {urgentPOs.map((po) => {
                        const isBusy = busyId === po.id;
                        return (
                          <div
                            key={po.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-bold text-slate-900">
                                  {po.po_number}
                                </span>
                                {renderStatusBadge(po)}
                              </div>
                              <p className="mt-1 text-sm font-medium text-slate-800">
                                {po.supplier_name}
                              </p>
                              <p className="text-xs text-slate-500">
                                ETA: {formatDateID(po.eta_date)} &middot;{" "}
                                {po.supplier_email}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                onClick={() => handleSendReminder(po)}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                              >
                                <Mail className="h-3.5 w-3.5" />
                                Email
                              </button>
                              <button
                                onClick={() => handleToggleRI(po)}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Input RI
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Recent Activity */}
                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Aktivitas Pengingat
                    </h2>
                    <button
                      onClick={() => setActiveTab("reminders")}
                      className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
                    >
                      Detail
                    </button>
                  </div>

                  {logs.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Belum ada riwayat email pengingat yang dikirim.
                    </p>
                  ) : (
                    <ul className="space-y-3">
                      {logs.slice(0, 5).map((log) => (
                        <li
                          key={log.id}
                          className="border-b border-slate-100 pb-2.5 last:border-0 last:pb-0"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-slate-800">
                              {log.po_number}
                            </span>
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
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            {log.supplier_email}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {formatDateTimeID(log.sent_at)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: DAFTAR PO */}
          {activeTab === "pos" && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ["outstanding", `Outstanding (${stats.outstanding})`],
                      ["overdue", `Jatuh Tempo (${stats.overdue})`],
                      ["received", `Sudah RI (${stats.received})`],
                      ["all", `Semua (${stats.total})`],
                    ] as [FilterMode, string][]
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setFilter(key)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        filter === key
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari No. PO, supplier, email..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                  />
                </div>
              </div>

              {filteredPOs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    Tidak ada PO yang cocok dengan filter ini.
                  </p>
                  <button
                    onClick={openAddModal}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
                  >
                    <Plus className="h-4 w-4" /> Tambah PO Baru
                  </button>
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-4 py-3">No. PO &amp; Barang</th>
                          <th className="px-4 py-3">Supplier</th>
                          <th className="px-4 py-3">ETA</th>
                          <th className="px-4 py-3">Status RI</th>
                          <th className="px-4 py-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredPOs.map((po) => {
                          const isReceived = po.ri_status === "received";
                          const waUrl = buildWhatsAppUrl(po);
                          const isBusy = busyId === po.id;
                          return (
                            <tr
                              key={po.id}
                              className="transition hover:bg-slate-50/80"
                            >
                              <td className="px-4 py-3.5 align-top">
                                <p className="font-mono text-xs font-semibold text-slate-900">
                                  {po.po_number}
                                </p>
                                {po.item_summary && (
                                  <p className="mt-0.5 max-w-xs text-[11px] text-slate-500">
                                    {po.item_summary}
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-3.5 align-top">
                                <p className="font-medium text-slate-800">
                                  {po.supplier_name}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {po.supplier_email}
                                </p>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5 align-top">
                                <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                                  {formatDateID(po.eta_date)}
                                </span>
                                {po.last_reminded_at && (
                                  <p className="mt-0.5 text-[10px] text-slate-400">
                                    Reminder: {po.reminder_count}x
                                  </p>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3.5 align-top">
                                {renderStatusBadge(po)}
                              </td>
                              <td className="px-4 py-3.5 align-top text-right">
                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  {!isReceived && (
                                    <button
                                      onClick={() => handleSendReminder(po)}
                                      disabled={isBusy}
                                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                                      title="Kirim Email Pengingat"
                                    >
                                      <Mail className="h-3.5 w-3.5" />
                                      Email
                                    </button>
                                  )}
                                  {!isReceived && waUrl && (
                                    <a
                                      href={waUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5" />
                                      WA
                                    </a>
                                  )}
                                  <button
                                    onClick={() => handleToggleRI(po)}
                                    disabled={isBusy}
                                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-medium disabled:opacity-50 ${
                                      isReceived
                                        ? "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                        : "bg-emerald-600 text-white hover:bg-emerald-700"
                                    }`}
                                  >
                                    {isReceived ? (
                                      <>
                                        <Undo2 className="h-3.5 w-3.5" />
                                        Batal RI
                                      </>
                                    ) : (
                                      <>
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        Sudah RI
                                      </>
                                    )}
                                  </button>
                                  <button
                                    onClick={() => openEditModal(po)}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                    title="Edit"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDeletePO(po)}
                                    disabled={isBusy}
                                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                    title="Hapus"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SUPPLIER */}
          {activeTab === "suppliers" && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {suppliers.map((sup) => (
                <div
                  key={sup.name}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                        <Building2 className="h-4 w-4" />
                      </div>
                      {sup.overduePO > 0 && (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700">
                          {sup.overduePO} Telat
                        </span>
                      )}
                    </div>
                    <h3 className="mt-3 text-sm font-semibold text-slate-900">
                      {sup.name}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">{sup.email}</p>
                    {sup.phone && (
                      <p className="text-xs text-slate-500">WA: {sup.phone}</p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                    <span className="text-slate-500">
                      Total PO:{" "}
                      <strong className="text-slate-900">{sup.totalPO}</strong>
                    </span>
                    <span className="text-slate-500">
                      Outstanding:{" "}
                      <strong className="text-indigo-600">
                        {sup.outstandingPO}
                      </strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 4: PENGINGAT EMAIL */}
          {activeTab === "reminders" && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Pengiriman Email Pengingat Otomatis
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Email dikirim ke <strong>Email Supplier</strong>{" "}
                      {notifyEmail
                        ? `dan di-CC ke ${notifyEmail}`
                        : "(bisa ditambah CC ke email kamu via NOTIFY_EMAIL)"}
                      . Jadwal otomatis berjalan setiap hari pukul 09.00 WIB.
                    </p>
                  </div>
                  <button
                    onClick={handleRunOverdueCheck}
                    disabled={checkingAll}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${
                        checkingAll ? "animate-spin" : ""
                      }`}
                    />
                    Jalankan Cek Sekarang
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  Riwayat Pengiriman
                </h3>
                {logs.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada email pengingat yang tercatat.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2.5">PO</th>
                          <th className="px-3 py-2.5">Tujuan Supplier</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-3 py-2.5">Keterangan</th>
                          <th className="px-3 py-2.5 text-right">Waktu</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {logs.map((log) => (
                          <tr key={log.id}>
                            <td className="px-3 py-2.5 font-mono font-semibold text-slate-800">
                              {log.po_number}
                            </td>
                            <td className="px-3 py-2.5 text-slate-600">
                              {log.supplier_email}
                            </td>
                            <td className="px-3 py-2.5">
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
                            </td>
                            <td className="px-3 py-2.5 text-slate-500">
                              {log.message}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right text-slate-400">
                              {formatDateTimeID(log.sent_at)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: PENGATURAN */}
          {activeTab === "settings" && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-indigo-600" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Database Supabase
                    </h3>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      storageMode === "supabase"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {storageMode === "supabase"
                      ? "Terhubung"
                      : "Belum Terhubung"}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  Agar data PO tersimpan permanen dan tidak hilang saat server
                  Vercel restart, masukkan{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5">
                    NEXT_PUBLIC_SUPABASE_URL
                  </code>{" "}
                  dan{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5">
                    SUPABASE_SERVICE_ROLE_KEY
                  </code>{" "}
                  di Vercel Environment Variables lalu jalankan{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5">
                    supabase/schema.sql
                  </code>
                  .
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-indigo-600" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Email Otomatis (Resend)
                    </h3>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      emailConfigured
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {emailConfigured ? "Aktif" : "Mode Simulasi"}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  Masukkan{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5">
                    RESEND_API_KEY
                  </code>{" "}
                  di Vercel agar email pengingat otomatis terkirim langsung ke
                  supplier. Tambahkan{" "}
                  <code className="rounded bg-slate-100 px-1 py-0.5">
                    NOTIFY_EMAIL
                  </code>{" "}
                  untuk CC ke email kamu atau pacar kamu.
                </p>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-[1px] sm:items-center sm:p-4">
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
