"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Database,
  Download,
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
  ShieldCheck,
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

function formatFullTodayID(): string {
  return new Date().toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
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

function getInitials(name: string): string {
  const cleaned = name
    .replace(/^(PT|CV|UD|TB)\.?\s+/i, "")
    .trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase() || "SP";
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
    let dueToday = 0;
    let onTrack = 0;
    let received = 0;

    for (const po of pos) {
      if (po.ri_status === "received") {
        received += 1;
      } else {
        outstanding += 1;
        if (po.eta_date < todayYMD) {
          overdue += 1;
        } else if (po.eta_date === todayYMD) {
          dueToday += 1;
        } else {
          onTrack += 1;
        }
      }
    }

    const needFollowUp = overdue + dueToday;
    const completionPct =
      pos.length > 0 ? Math.round((received / pos.length) * 100) : 0;

    return {
      total: pos.length,
      outstanding,
      overdue,
      dueToday,
      onTrack,
      needFollowUp,
      received,
      completionPct,
    };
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
        receivedPO: number;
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
        else existing.receivedPO += 1;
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
          receivedPO: isOut ? 0 : 1,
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

  function handleExportCSV() {
    const header = [
      "No PO",
      "Supplier",
      "Email Supplier",
      "WhatsApp",
      "ETA",
      "Status RI",
      "No RI",
      "Barang / Catatan",
    ];
    const rows = pos.map((po) => [
      po.po_number,
      po.supplier_name,
      po.supplier_email,
      po.supplier_phone || "",
      po.eta_date,
      po.ri_status === "received" ? "Sudah Input RI" : "Outstanding",
      po.ri_number || "",
      (po.item_summary || "").replace(/"/g, '""'),
    ]);
    const csv = [
      header.join(","),
      ...rows.map((r) => r.map((v) => `"${v}"`).join(",")),
    ].join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `potrack-export-${todayYMD}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
      badge: stats.needFollowUp > 0 ? stats.needFollowUp : undefined,
    },
    { id: "settings", label: "Pengaturan", icon: Settings },
  ];

  const pageTitles: Record<NavTab, { title: string; subtitle: string }> = {
    overview: {
      title: "Dashboard",
      subtitle: "Ringkasan operasional PO, status RI, dan jadwal kedatangan.",
    },
    pos: {
      title: "Daftar Purchase Order",
      subtitle: "Pantau seluruh PO aktif, input RI, dan follow-up supplier.",
    },
    suppliers: {
      title: "Direktori Supplier",
      subtitle: "Daftar kontak supplier dan rekap PO outstanding.",
    },
    reminders: {
      title: "Pengingat Email Otomatis",
      subtitle: "Riwayat pengiriman email dan preview template pengingat.",
    },
    settings: {
      title: "Pengaturan & Integrasi",
      subtitle: "Status database Supabase, email Resend, dan jadwal cron.",
    },
  };

  function renderStatusBadge(po: PurchaseOrder) {
    const dayDiff = getDayDiff(po.eta_date, todayYMD);
    const isReceived = po.ri_status === "received";
    const isOverdue = !isReceived && dayDiff < 0;
    const isDueToday = !isReceived && dayDiff === 0;

    if (isReceived) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200/80">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Sudah RI{po.ri_number ? ` · ${po.ri_number}` : ""}
        </span>
      );
    }
    if (isOverdue) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200/80">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
          Telat {Math.abs(dayDiff)} hari
        </span>
      );
    }
    if (isDueToday) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200/80">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          ETA Hari Ini
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200/80">
        <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
        On-Track (H-{dayDiff})
      </span>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F6F7FB] text-slate-900">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Executive Dark Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[264px] flex-col overflow-hidden bg-[#0B1020] text-slate-200 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Subtle top ambient light */}
        <div className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full bg-indigo-600/20 blur-3xl" />

        {/* Brand Header */}
        <div className="relative z-10 flex h-18 items-center justify-between border-b border-white/[0.07] px-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/30">
              <PackageCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[15px] font-bold tracking-tight text-white">
                POTrack
              </p>
              <p className="text-[11px] font-medium text-slate-400">
                HanedaPride
              </p>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Nav Menu */}
        <nav className="relative z-10 flex-1 space-y-1 px-3.5 py-5">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Workspace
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
                className={`group relative flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-[13px] font-medium transition-all ${
                  isActive
                    ? "bg-gradient-to-r from-indigo-500/20 to-violet-500/10 text-white ring-1 ring-inset ring-indigo-400/25"
                    : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-100"
                }`}
              >
                {isActive && (
                  <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-indigo-400" />
                )}
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 transition-colors ${
                      isActive
                        ? "text-indigo-300"
                        : "text-slate-500 group-hover:text-slate-300"
                    }`}
                  />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      isActive
                        ? "bg-indigo-500/30 text-indigo-100"
                        : item.id === "reminders"
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-white/[0.08] text-slate-300"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Connection Health Card */}
        <div className="relative z-10 mx-3.5 mb-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 text-[11px]">
          <p className="mb-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Status Sistem
          </p>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Database</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
                <span
                  className={`h-2 w-2 rounded-full ${
                    storageMode === "supabase"
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]"
                      : "bg-amber-400"
                  }`}
                />
                {storageMode === "supabase" ? "Supabase" : "Lokal"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Email Auto</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
                <span
                  className={`h-2 w-2 rounded-full ${
                    emailConfigured
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]"
                      : "bg-amber-400"
                  }`}
                />
                {emailConfigured ? "Aktif" : "Simulasi"}
              </span>
            </div>
          </div>
        </div>

        {/* Profile Footer */}
        <div className="relative z-10 border-t border-white/[0.07] p-3.5">
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-white/[0.04] px-3 py-2.5 ring-1 ring-inset ring-white/[0.06]">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-bold text-white shadow-sm">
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
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-400"
              title="Keluar"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Sticky Header */}
        <header className="sticky top-0 z-20 flex h-18 items-center justify-between border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md sm:px-7">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 shadow-2xs hover:bg-slate-50 lg:hidden"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                {pageTitles[activeTab].title}
              </h1>
              <p className="hidden text-xs text-slate-500 sm:block">
                {pageTitles[activeTab].subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCSV}
              className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 md:inline-flex"
              title="Download CSV"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Export
            </button>
            <button
              onClick={handleRunOverdueCheck}
              disabled={checkingAll}
              className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-60 sm:inline-flex"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-indigo-600 ${
                  checkingAll ? "animate-spin" : ""
                }`}
              />
              Cek Pengingat
            </button>
            <button
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:from-indigo-500 hover:to-violet-500"
            >
              <Plus className="h-4 w-4" />
              Tambah PO
            </button>
          </div>
        </header>

        {/* Page Container */}
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-4 sm:p-7">
          {/* Toast */}
          {toast && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-medium shadow-sm ${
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
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 font-semibold text-white hover:bg-indigo-700"
                  >
                    Buka Email <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <button
                  onClick={() => setToast(null)}
                  className="rounded-lg p-1 hover:bg-black/5"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* TAB 1: DASHBOARD OVERVIEW */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              {/* Hero Welcome Banner */}
              <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#172042] to-[#231B52] p-6 text-white shadow-lg shadow-indigo-950/15 sm:p-7">
                <div className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-indigo-500/25 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-16 left-1/3 h-48 w-48 rounded-full bg-violet-500/20 blur-3xl" />

                <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-medium text-indigo-200 backdrop-blur-sm">
                      <Calendar className="h-3 w-3" />
                      {formatFullTodayID()}
                    </div>
                    <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                      Halo, {user.displayName}
                    </h2>
                    <p className="max-w-lg text-xs leading-relaxed text-slate-300 sm:text-sm">
                      {stats.needFollowUp > 0
                        ? `Ada ${stats.needFollowUp} PO outstanding yang perlu di-follow up hari ini karena sudah mendekati atau melewati ETA.`
                        : "Semua PO berjalan lancar! Tidak ada PO outstanding yang melewati jadwal ETA hari ini."}
                    </p>
                  </div>

                  {/* RI Completion Progress Widget */}
                  <div className="w-full rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-md lg:w-72">
                    <div className="flex items-end justify-between">
                      <div>
                        <p className="text-[11px] font-medium text-slate-300">
                          Progress Input RI
                        </p>
                        <p className="mt-0.5 text-2xl font-bold text-white">
                          {stats.completionPct}%
                        </p>
                      </div>
                      <span className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                        {stats.received}/{stats.total} Selesai
                      </span>
                    </div>
                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-violet-400 to-emerald-400 transition-all duration-500"
                        style={{ width: `${stats.completionPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* 4 Elevated KPI Cards */}
              <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <button
                  onClick={() => {
                    setFilter("all");
                    setActiveTab("pos");
                  }}
                  className="group rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-12px_rgba(15,23,42,0.08)] transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                      <FileText className="h-5 w-5" />
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-slate-600" />
                  </div>
                  <p className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
                    {stats.total}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-500">
                    Total PO Tercatat
                  </p>
                </button>

                <button
                  onClick={() => {
                    setFilter("outstanding");
                    setActiveTab("pos");
                  }}
                  className="group rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-12px_rgba(15,23,42,0.08)] transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                      <Clock className="h-5 w-5" />
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-indigo-600" />
                  </div>
                  <p className="mt-4 text-2xl font-bold tracking-tight text-indigo-600">
                    {stats.outstanding}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-500">
                    Outstanding (Belum RI)
                  </p>
                </button>

                <button
                  onClick={() => {
                    setFilter("overdue");
                    setActiveTab("pos");
                  }}
                  className="group rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-12px_rgba(15,23,42,0.08)] transition hover:-translate-y-0.5 hover:border-rose-300 hover:shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                      <AlertTriangle className="h-5 w-5" />
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-rose-600" />
                  </div>
                  <p className="mt-4 text-2xl font-bold tracking-tight text-rose-600">
                    {stats.needFollowUp}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-500">
                    Perlu Follow-up
                  </p>
                </button>

                <button
                  onClick={() => {
                    setFilter("received");
                    setActiveTab("pos");
                  }}
                  className="group rounded-2xl border border-slate-200/80 bg-white p-5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-12px_rgba(15,23,42,0.08)] transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                      <CheckCircle2 className="h-5 w-5" />
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-emerald-600" />
                  </div>
                  <p className="mt-4 text-2xl font-bold tracking-tight text-emerald-600">
                    {stats.received}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-500">
                    Sudah Input RI
                  </p>
                </button>
              </section>

              {/* Visual Distribution Bar */}
              {stats.total > 0 && (
                <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Distribusi Status PO
                    </h3>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] font-medium text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                        Sudah RI ({stats.received})
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-indigo-500" />
                        On-Track ({stats.onTrack})
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                        ETA Hari Ini ({stats.dueToday})
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                        Telat ({stats.overdue})
                      </span>
                    </div>
                  </div>
                  <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                    {stats.received > 0 && (
                      <div
                        className="bg-emerald-500 transition-all"
                        style={{
                          width: `${(stats.received / stats.total) * 100}%`,
                        }}
                      />
                    )}
                    {stats.onTrack > 0 && (
                      <div
                        className="bg-indigo-500 transition-all"
                        style={{
                          width: `${(stats.onTrack / stats.total) * 100}%`,
                        }}
                      />
                    )}
                    {stats.dueToday > 0 && (
                      <div
                        className="bg-amber-400 transition-all"
                        style={{
                          width: `${(stats.dueToday / stats.total) * 100}%`,
                        }}
                      />
                    )}
                    {stats.overdue > 0 && (
                      <div
                        className="bg-rose-500 transition-all"
                        style={{
                          width: `${(stats.overdue / stats.total) * 100}%`,
                        }}
                      />
                    )}
                  </div>
                </section>
              )}

              {/* Priority Follow-up & Activity Grid */}
              <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                {/* Urgent List */}
                <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.06)] sm:p-6 lg:col-span-2">
                  <div className="mb-5 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        Prioritas Follow-up
                      </h2>
                      <p className="text-xs text-slate-500">
                        PO outstanding dengan ETA hari ini atau sudah terlewat
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setFilter("overdue");
                        setActiveTab("pos");
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                    >
                      Lihat Semua
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {urgentPOs.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 py-10 text-center">
                      <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
                      <p className="mt-2 text-sm font-semibold text-slate-700">
                        Semua PO terkendali!
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Tidak ada PO outstanding yang melewati ETA hari ini.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {urgentPOs.map((po) => {
                        const isBusy = busyId === po.id;
                        const isOverdue = po.eta_date < todayYMD;
                        const waUrl = buildWhatsAppUrl(po);
                        return (
                          <div
                            key={po.id}
                            className={`relative overflow-hidden rounded-2xl border bg-white p-4 transition hover:shadow-sm ${
                              isOverdue
                                ? "border-rose-200/90"
                                : "border-amber-200/90"
                            }`}
                          >
                            <span
                              className={`absolute inset-y-0 left-0 w-1 ${
                                isOverdue ? "bg-rose-500" : "bg-amber-400"
                              }`}
                            />
                            <div className="flex flex-wrap items-center justify-between gap-3 pl-2">
                              <div className="flex items-start gap-3">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-bold text-slate-700">
                                  {getInitials(po.supplier_name)}
                                </div>
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-900">
                                      {po.po_number}
                                    </span>
                                    {renderStatusBadge(po)}
                                  </div>
                                  <p className="mt-1 text-sm font-semibold text-slate-900">
                                    {po.supplier_name}
                                  </p>
                                  <p className="text-xs text-slate-500">
                                    ETA {formatDateID(po.eta_date)} &middot;{" "}
                                    {po.supplier_email}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  onClick={() => handleSendReminder(po)}
                                  disabled={isBusy}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                                >
                                  <Mail className="h-3.5 w-3.5" />
                                  Email
                                </button>
                                {waUrl && (
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
                                  >
                                    <MessageCircle className="h-3.5 w-3.5" />
                                    WA
                                  </a>
                                )}
                                <button
                                  onClick={() => handleToggleRI(po)}
                                  disabled={isBusy}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Sudah RI
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Timeline Activity Feed */}
                <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.06)] sm:p-6">
                  <div className="mb-5 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900">
                      Log Pengingat
                    </h2>
                    <button
                      onClick={() => setActiveTab("reminders")}
                      className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                    >
                      Semua
                    </button>
                  </div>

                  {logs.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-8 text-center">
                      <BellRing className="mx-auto h-6 w-6 text-slate-300" />
                      <p className="mt-2 text-xs font-medium text-slate-500">
                        Belum ada email pengingat dikirim.
                      </p>
                    </div>
                  ) : (
                    <div className="relative space-y-4 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-slate-200">
                      {logs.slice(0, 6).map((log) => (
                        <div key={log.id} className="relative pl-6">
                          <span
                            className={`absolute left-0 top-1.5 h-3.5 w-3.5 rounded-full border-2 border-white ${
                              log.status === "sent"
                                ? "bg-emerald-500"
                                : log.status === "simulated"
                                ? "bg-amber-400"
                                : "bg-rose-500"
                            }`}
                          />
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-slate-800">
                              {log.po_number}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {formatDateTimeID(log.sent_at)}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            {log.supplier_email}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: DAFTAR PO */}
          {activeTab === "pos" && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
                  {(
                    [
                      ["outstanding", `Outstanding (${stats.outstanding})`],
                      ["overdue", `Jatuh Tempo (${stats.needFollowUp})`],
                      ["received", `Sudah RI (${stats.received})`],
                      ["all", `Semua (${stats.total})`],
                    ] as [FilterMode, string][]
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      onClick={() => setFilter(key)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        filter === key
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari No. PO, supplier, email..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  />
                </div>
              </div>

              {filteredPOs.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-300 bg-white py-14 text-center">
                  <p className="text-sm font-semibold text-slate-700">
                    Tidak ada PO yang cocok dengan filter ini.
                  </p>
                  <button
                    onClick={openAddModal}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Plus className="h-4 w-4" /> Tambah PO Baru
                  </button>
                </div>
              ) : (
                <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.06)]">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-5 py-3.5">No. PO &amp; Catatan</th>
                          <th className="px-5 py-3.5">Supplier</th>
                          <th className="px-5 py-3.5">Estimasi (ETA)</th>
                          <th className="px-5 py-3.5">Status RI</th>
                          <th className="px-5 py-3.5 text-right">Aksi</th>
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
                              className="transition hover:bg-slate-50/90"
                            >
                              <td className="px-5 py-4 align-top">
                                <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-900">
                                  {po.po_number}
                                </span>
                                {po.item_summary && (
                                  <p className="mt-1.5 max-w-xs text-[11px] leading-relaxed text-slate-500">
                                    {po.item_summary}
                                  </p>
                                )}
                              </td>
                              <td className="px-5 py-4 align-top">
                                <div className="flex items-center gap-2.5">
                                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-[11px] font-bold text-indigo-700">
                                    {getInitials(po.supplier_name)}
                                  </div>
                                  <div>
                                    <p className="font-semibold text-slate-900">
                                      {po.supplier_name}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      {po.supplier_email}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-5 py-4 align-top">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                                  {formatDateID(po.eta_date)}
                                </span>
                                {po.last_reminded_at && (
                                  <p className="mt-1 text-[10px] text-slate-400">
                                    Diingatkan {po.reminder_count}x
                                  </p>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-5 py-4 align-top">
                                {renderStatusBadge(po)}
                              </td>
                              <td className="px-5 py-4 align-top text-right">
                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                  {!isReceived && (
                                    <button
                                      onClick={() => handleSendReminder(po)}
                                      disabled={isBusy}
                                      className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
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
                                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100"
                                    >
                                      <MessageCircle className="h-3.5 w-3.5" />
                                      WA
                                    </a>
                                  )}
                                  <button
                                    onClick={() => handleToggleRI(po)}
                                    disabled={isBusy}
                                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-50 ${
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
              {suppliers.map((sup) => {
                const donePct =
                  sup.totalPO > 0
                    ? Math.round((sup.receivedPO / sup.totalPO) * 100)
                    : 0;
                return (
                  <div
                    key={sup.name}
                    className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-12px_rgba(15,23,42,0.08)] transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-bold text-white shadow-sm">
                          {getInitials(sup.name)}
                        </div>
                        {sup.overduePO > 0 ? (
                          <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[10px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
                            {sup.overduePO} Jatuh Tempo
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                            Aman
                          </span>
                        )}
                      </div>
                      <h3 className="mt-4 text-sm font-bold text-slate-900">
                        {sup.name}
                      </h3>
                      <p className="mt-1 truncate text-xs text-slate-500">
                        {sup.email}
                      </p>
                      {sup.phone && (
                        <p className="mt-0.5 text-xs text-slate-500">
                          WA: {sup.phone}
                        </p>
                      )}
                    </div>

                    <div className="mt-5 space-y-2 border-t border-slate-100 pt-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">
                          Selesai RI ({sup.receivedPO}/{sup.totalPO})
                        </span>
                        <span className="font-semibold text-indigo-600">
                          {sup.outstandingPO} Outstanding
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${donePct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 4: PENGINGAT EMAIL */}
          {activeTab === "reminders" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <div className="flex flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <div>
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-semibold text-indigo-700">
                      <BellRing className="h-3.5 w-3.5" />
                      Jadwal Otomatis: Setiap Hari 09.00 WIB
                    </div>
                    <h2 className="mt-3 text-base font-bold text-slate-900">
                      Pengingat Email ke Supplier
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                      Sistem mengecek otomatis setiap pagi semua PO yang masih{" "}
                      <strong>Outstanding</strong> dan sudah melewati ETA, lalu
                      mengirim email follow-up ke{" "}
                      <strong>Email Supplier</strong>
                      {notifyEmail
                        ? ` (CC ke ${notifyEmail}).`
                        : " (bisa ditambah CC ke email kamu via NOTIFY_EMAIL)."}
                    </p>
                  </div>
                  <div className="mt-5">
                    <button
                      onClick={handleRunOverdueCheck}
                      disabled={checkingAll}
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          checkingAll ? "animate-spin" : ""
                        }`}
                      />
                      Jalankan Cek Jatuh Tempo Sekarang
                    </button>
                  </div>
                </div>

                {/* Live Email Template Preview */}
                <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Preview Template Email
                  </p>
                  <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-700">
                    <p className="font-semibold text-slate-900">
                      Subject: Follow Up Kedatangan PO HEI20263768 - CV.
                      PROHITECH
                    </p>
                    <p className="mt-2 whitespace-pre-line leading-relaxed text-slate-600">
                      Halo Tim CV. PROHITECH,{"\n\n"}Izin follow up untuk
                      pesanan PO HEI20263768 yang belum tercatat masuk
                      (Receiving Input / masih outstanding). Mohon bantuannya
                      untuk update jadwal kedatangan atau nomor resi pengiriman
                      terbaru ya. Terima kasih banyak.
                    </p>
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="border-b border-slate-100 px-6 py-4">
                  <h3 className="text-sm font-bold text-slate-900">
                    Riwayat Pengiriman Email
                  </h3>
                </div>
                {logs.length === 0 ? (
                  <p className="px-6 py-8 text-center text-xs text-slate-500">
                    Belum ada email pengingat yang tercatat.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold uppercase text-slate-500">
                        <tr>
                          <th className="px-5 py-3">No. PO</th>
                          <th className="px-5 py-3">Tujuan Supplier</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3">Keterangan</th>
                          <th className="px-5 py-3 text-right">Waktu</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {logs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-50/60">
                            <td className="px-5 py-3.5 font-mono font-semibold text-slate-800">
                              {log.po_number}
                            </td>
                            <td className="px-5 py-3.5 text-slate-600">
                              {log.supplier_email}
                            </td>
                            <td className="px-5 py-3.5">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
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
                            <td className="px-5 py-3.5 text-slate-500">
                              {log.message}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-right text-slate-400">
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
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                      <Database className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Database Supabase
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Penyimpanan permanen PostgreSQL
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                      storageMode === "supabase"
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                        : "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200"
                    }`}
                  >
                    {storageMode === "supabase"
                      ? "Terhubung"
                      : "Belum Terhubung"}
                  </span>
                </div>
                <p className="mt-4 text-xs leading-relaxed text-slate-600">
                  {storageMode === "supabase"
                    ? "Semua data Purchase Order, status RI, dan riwayat pengingat tersimpan aman dan permanen di Supabase PostgreSQL dengan Row Level Security (RLS)."
                    : "Hubungkan NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di Vercel Environment Variables."}
                </p>
              </div>

              <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                      <Mail className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Email Otomatis (Resend)
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Pengiriman follow-up otomatis ke supplier
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                      emailConfigured
                        ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                        : "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200"
                    }`}
                  >
                    {emailConfigured ? "Aktif" : "Mode Simulasi"}
                  </span>
                </div>
                <p className="mt-4 text-xs leading-relaxed text-slate-600">
                  Tambahkan{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px]">
                    RESEND_API_KEY
                  </code>{" "}
                  di Vercel agar email pengingat terkirim nyata ke supplier, dan{" "}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px]">
                    NOTIFY_EMAIL
                  </code>{" "}
                  untuk CC ke email pribadi kamu.
                </p>
              </div>

              <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Akses 2 Akun Pribadi
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Saat ini login sebagai <strong>{user.displayName}</strong>{" "}
                      ({user.role})
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl sm:p-7">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {form.id ? "Edit Data PO" : "Tambah PO Baru"}
                </h2>
                <p className="text-xs text-slate-500">
                  Catat nomor PO, kontak supplier, dan estimasi kedatangan.
                </p>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {!form.id && (
              <div className="mb-5 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-3.5">
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-indigo-800">
                  <Sparkles className="h-3.5 w-3.5" />
                  Tempel cuplikan email supplier (opsional)
                </label>
                <div className="flex gap-2">
                  <textarea
                    rows={2}
                    value={emailPaste}
                    onChange={(e) => setEmailPaste(e.target.value)}
                    placeholder="Contoh: PO HEI20263768 CV. PROHITECH sales@prohitech.co.id estimasi 12/12/2026..."
                    className="w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={parseFromEmailText}
                    className="shrink-0 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
                  >
                    Isi Otomatis
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleSavePO} className="space-y-4">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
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
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 font-mono text-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Estimasi Kedatangan (ETA) *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.eta_date}
                    onChange={(e) =>
                      setForm({ ...form, eta_date: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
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
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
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
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    No. WhatsApp (Opsional)
                  </label>
                  <input
                    type="text"
                    value={form.supplier_phone}
                    onChange={(e) =>
                      setForm({ ...form, supplier_phone: e.target.value })
                    }
                    placeholder="0812xxxxxxxx"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Barang / Catatan Email
                </label>
                <textarea
                  rows={2}
                  value={form.item_summary}
                  onChange={(e) =>
                    setForm({ ...form, item_summary: e.target.value })
                  }
                  placeholder="Nama barang, qty, atau catatan pengiriman dari email..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>

              {form.id && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Nomor RI (jika sudah input)
                  </label>
                  <input
                    type="text"
                    value={form.ri_number}
                    onChange={(e) =>
                      setForm({ ...form, ri_number: e.target.value })
                    }
                    placeholder="RI-2026-xxxx"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 font-mono text-sm outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  />
                </div>
              )}

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 py-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Pengingat Email Otomatis
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Kirim email ke supplier jika lewat ETA &amp; belum input RI
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.auto_remind}
                  onChange={(e) =>
                    setForm({ ...form, auto_remind: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60"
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
