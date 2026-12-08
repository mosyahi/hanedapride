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
  Eye,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  DEFAULT_EMAIL_BODY_TEMPLATE,
  DEFAULT_EMAIL_SUBJECT_TEMPLATE,
} from "@/lib/emailTemplate";
import type {
  AppSettings,
  PurchaseOrder,
  ReminderLog,
  SessionUser,
} from "@/lib/types";
import ImportExcelModal from "./ImportExcelModal";
import EmailChooserModal from "./EmailChooserModal";
import PODetailModal from "./PODetailModal";

interface Props {
  user: SessionUser;
  initialPOs: PurchaseOrder[];
  initialLogs: ReminderLog[];
  initialSettings: AppSettings;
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
  project_info: string;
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
  const cleaned = name.replace(/^(PT|CV|UD|TB)\.?\s+/i, "").trim();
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

const TEMPLATE_PLACEHOLDERS = [
  "{po_number}",
  "{supplier_name}",
  "{eta_date}",
  "{item_summary}",
  "{project}",
];

export default function DashboardClient({
  user,
  initialPOs,
  initialLogs,
  initialSettings,
  storageMode,
  emailConfigured,
  notifyEmail,
}: Props) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pos, setPos] = useState<PurchaseOrder[]>(initialPOs);
  const [logs, setLogs] = useState<ReminderLog[]>(initialLogs);
  const [settings, setSettings] = useState<AppSettings>(initialSettings);

  // Template editor draft state
  const [tplSubject, setTplSubject] = useState(
    initialSettings.email_subject_template
  );
  const [tplBody, setTplBody] = useState(initialSettings.email_body_template);
  const [savingSettings, setSavingSettings] = useState(false);

  const [filter, setFilter] = useState<FilterMode>("outstanding");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [checkingAll, setCheckingAll] = useState(false);
  const [toast, setToast] = useState<{
    type: "success" | "info" | "error";
    text: string;
    mailtoUrl?: string;
  } | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [emailTargetPO, setEmailTargetPO] = useState<PurchaseOrder | null>(
    null
  );
  const [detailPO, setDetailPO] = useState<PurchaseOrder | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [emailPaste, setEmailPaste] = useState("");
  const [form, setForm] = useState<POFormState>({
    po_number: "",
    supplier_name: "",
    supplier_email: "",
    supplier_phone: "",
    project_info: "",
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
        const itemsText = Array.isArray(po.items)
          ? po.items
              .map((it) => `${it.part_number} ${it.part_name} ${it.mat_no || ""}`)
              .join(" ")
          : "";
        const hay =
          `${po.po_number} ${po.supplier_name} ${po.supplier_email} ${po.project_info || ""} ${po.item_summary} ${itemsText} ${po.ri_number || ""}`.toLowerCase();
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
        if (!existing.email && po.supplier_email) {
          existing.email = po.supplier_email;
        }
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
        settings?: AppSettings;
      };
      setPos(data.pos);
      setLogs(data.logs);
      if (data.settings) {
        setSettings(data.settings);
      }
    }
  }

  async function handleToggleAutoRemind() {
    setSavingSettings(true);
    setToast(null);
    const nextVal = !settings.auto_remind_enabled;
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ auto_remind_enabled: nextVal }),
      });
      const data = (await res.json()) as {
        settings?: AppSettings;
        error?: string;
      };
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Gagal mengubah pengaturan.",
        });
        return;
      }
      if (data.settings) setSettings(data.settings);
      setToast({
        type: "success",
        text: nextVal
          ? "Email otomatis harian diaktifkan (ON)."
          : "Email otomatis harian dimatikan (OFF — kirim manual via Outlook/Gmail).",
      });
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveTemplate(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setToast(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email_subject_template: tplSubject,
          email_body_template: tplBody,
        }),
      });
      const data = (await res.json()) as {
        settings?: AppSettings;
        error?: string;
      };
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Gagal menyimpan template email.",
        });
        return;
      }
      if (data.settings) setSettings(data.settings);
      setToast({
        type: "success",
        text: "Template email berhasil disimpan ke Supabase.",
      });
    } finally {
      setSavingSettings(false);
    }
  }

  function handleResetTemplate() {
    setTplSubject(DEFAULT_EMAIL_SUBJECT_TEMPLATE);
    setTplBody(DEFAULT_EMAIL_BODY_TEMPLATE);
  }

  function handleExportCSV() {
    const header = [
      "No PO",
      "Project",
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
      po.project_info || "",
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
      project_info: "",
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
      supplier_email: po.supplier_email || "",
      supplier_phone: po.supplier_phone || "",
      project_info: po.project_info || "",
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
          project_info: form.project_info,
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
        skipped?: boolean;
        reason?: string;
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
      if (data.skipped) {
        setToast({
          type: "info",
          text:
            data.reason ||
            "Email otomatis sedang OFF. Aktifkan dulu jika ingin kirim otomatis.",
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
      label: "Email & Template",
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
      title: "Email & Template Follow-up",
      subtitle: "Atur format template email fleksibel dan pantau riwayat kirim.",
    },
    settings: {
      title: "Pengaturan & Integrasi",
      subtitle: "Toggle email otomatis, status Supabase, dan akun terdaftar.",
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
      <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 ring-1 ring-inset ring-blue-200/70">
        <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
        On-Track (H-{dayDiff})
      </span>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/35 backdrop-blur-[2px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Clean Light Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[252px] flex-col border-r border-slate-200 bg-white text-slate-700 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <PackageCheck className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold leading-none tracking-tight text-slate-900">
                POTrack
              </p>
              <p className="mt-1 text-[11px] font-medium text-slate-500">
                HanedaPride
              </p>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Nav Menu */}
        <nav className="flex-1 space-y-0.5 px-3 py-4">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Menu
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
                className={`group flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] transition-colors ${
                  isActive
                    ? "bg-slate-100 font-semibold text-slate-900"
                    : "font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 transition-colors ${
                      isActive
                        ? "text-slate-900"
                        : "text-slate-400 group-hover:text-slate-600"
                    }`}
                  />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                      item.id === "reminders"
                        ? "bg-rose-50 text-rose-700"
                        : isActive
                        ? "bg-white text-slate-700 ring-1 ring-inset ring-slate-200"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* System Status Card */}
        <div className="mx-3 mb-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px]">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Status Sistem
          </p>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Database</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    storageMode === "supabase"
                      ? "bg-emerald-500"
                      : "bg-amber-500"
                  }`}
                />
                {storageMode === "supabase" ? "Supabase" : "Lokal"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Auto-Email</span>
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    settings.auto_remind_enabled
                      ? "bg-emerald-500"
                      : "bg-slate-400"
                  }`}
                />
                {settings.auto_remind_enabled ? "ON" : "OFF (Manual)"}
              </span>
            </div>
          </div>
        </div>

        {/* Profile Footer */}
        <div className="border-t border-slate-200 p-3">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700">
                {user.displayName.slice(0, 2).toUpperCase()}
              </div>
              <div className="truncate">
                <p className="truncate text-xs font-semibold text-slate-900">
                  {user.displayName}
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {user.role}
                </p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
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
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-7">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
              aria-label="Buka menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-900">
                {pageTitles[activeTab].title}
              </h1>
              <p className="hidden text-xs text-slate-500 sm:block">
                {pageTitles[activeTab].subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              <span className="hidden sm:inline">Import Excel</span>
            </button>
            <button
              onClick={handleExportCSV}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 md:inline-flex"
              title="Download CSV"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Export
            </button>
            <button
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-slate-800"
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
                  : "border-blue-200 bg-blue-50 text-blue-800"
              }`}
            >
              <span>{toast.text}</span>
              <div className="flex items-center gap-2">
                {toast.mailtoUrl && (
                  <a
                    href={toast.mailtoUrl}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 font-semibold text-white hover:bg-blue-700"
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
              {/* Clean Light Summary Header */}
              <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
                <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
                  <div className="space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      {formatFullTodayID()}
                    </div>
                    <h2 className="text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">
                      Halo, {user.displayName}
                    </h2>
                    <p className="max-w-lg text-xs leading-relaxed text-slate-600 sm:text-sm">
                      {stats.needFollowUp > 0
                        ? `Ada ${stats.needFollowUp} PO outstanding yang perlu di-follow up hari ini karena sudah mendekati atau melewati ETA.`
                        : "Semua PO berjalan lancar. Tidak ada PO outstanding yang melewati jadwal ETA hari ini."}
                    </p>
                    <div className="pt-2">
                      <button
                        onClick={() => setImportOpen(true)}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                      >
                        <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                        Upload Excel Purchase Part / Work Order
                      </button>
                    </div>
                  </div>

                  {/* RI Completion Progress Widget */}
                  <div className="w-full rounded-xl border border-slate-200 bg-slate-50 p-4 lg:w-72">
                    <div className="flex items-end justify-between">
                      <div>
                        <p className="text-[11px] font-medium text-slate-500">
                          Progress Input RI
                        </p>
                        <p className="mt-0.5 text-2xl font-bold tabular-nums text-slate-900">
                          {stats.completionPct}%
                        </p>
                      </div>
                      <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        {stats.received}/{stats.total} Selesai
                      </span>
                    </div>
                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all duration-500"
                        style={{ width: `${stats.completionPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* 4 Clean KPI Cards */}
              <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <button
                  onClick={() => {
                    setFilter("all");
                    setActiveTab("pos");
                  }}
                  className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-slate-300 sm:p-5"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700">
                      <FileText className="h-4 w-4" />
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-slate-600" />
                  </div>
                  <p className="mt-3.5 text-2xl font-bold tracking-tight tabular-nums text-slate-900">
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
                  className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-blue-300 sm:p-5"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
                      <Clock className="h-4 w-4" />
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-blue-600" />
                  </div>
                  <p className="mt-3.5 text-2xl font-bold tracking-tight tabular-nums text-blue-700">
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
                  className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-rose-300 sm:p-5"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-100 bg-rose-50 text-rose-700">
                      <AlertTriangle className="h-4 w-4" />
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-rose-600" />
                  </div>
                  <p className="mt-3.5 text-2xl font-bold tracking-tight tabular-nums text-rose-700">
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
                  className="group rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-300 sm:p-5"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-100 bg-emerald-50 text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" />
                    </div>
                    <ArrowUpRight className="h-4 w-4 text-slate-300 transition group-hover:text-emerald-600" />
                  </div>
                  <p className="mt-3.5 text-2xl font-bold tracking-tight tabular-nums text-emerald-700">
                    {stats.received}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-500">
                    Sudah Input RI
                  </p>
                </button>
              </section>

              {/* Visual Distribution Bar */}
              {stats.total > 0 && (
                <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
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
                        <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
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
                        className="bg-blue-500 transition-all"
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
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6 lg:col-span-2">
                  <div className="mb-5 flex items-center justify-between">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">
                        Prioritas Follow-up
                      </h2>
                      <p className="text-xs text-slate-500">
                        Klik Email untuk langsung buka Outlook / Gmail
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setFilter("overdue");
                        setActiveTab("pos");
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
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
                                  {po.project_info && (
                                    <p className="text-[11px] font-medium text-blue-600">
                                      {po.project_info}
                                    </p>
                                  )}
                                  <p className="text-xs text-slate-500">
                                    ETA {formatDateID(po.eta_date)}
                                    {po.supplier_email
                                      ? ` · ${po.supplier_email}`
                                      : ""}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  onClick={() => setEmailTargetPO(po)}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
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
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs sm:p-6">
                  <div className="mb-5 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900">
                      Log Follow-up
                    </h2>
                    <button
                      onClick={() => setActiveTab("reminders")}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                    >
                      Semua
                    </button>
                  </div>

                  {logs.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-8 text-center">
                      <BellRing className="mx-auto h-6 w-6 text-slate-300" />
                      <p className="mt-2 text-xs font-medium text-slate-500">
                        Belum ada riwayat follow-up email.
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
                            {log.message}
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
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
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
                    placeholder="Cari No. PO, project, supplier..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
              </div>

              {filteredPOs.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white py-14 text-center">
                  <p className="text-sm font-semibold text-slate-700">
                    Tidak ada PO yang cocok dengan filter ini.
                  </p>
                  <div className="mt-3 flex justify-center gap-2">
                    <button
                      onClick={() => setImportOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      <FileSpreadsheet className="h-4 w-4" /> Import Excel
                    </button>
                    <button
                      onClick={openAddModal}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <Plus className="h-4 w-4" /> Tambah PO Baru
                    </button>
                  </div>
                </div>
              ) : (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-5 py-3.5">No. PO &amp; Project</th>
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
                              <td
                                onClick={() => setDetailPO(po)}
                                className="cursor-pointer px-5 py-3.5 align-top"
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="inline-block rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-slate-900">
                                    {po.po_number}
                                  </span>
                                  {po.items && po.items.length > 0 && (
                                    <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                      {po.items.length} part
                                    </span>
                                  )}
                                  {po.total_amount && po.total_amount > 0 ? (
                                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                                      {new Intl.NumberFormat("id-ID", {
                                        style: "currency",
                                        currency: "IDR",
                                        maximumFractionDigits: 0,
                                      }).format(po.total_amount)}
                                    </span>
                                  ) : null}
                                </div>
                                {po.project_info && (
                                  <p className="mt-1 max-w-xs truncate text-[11px] font-medium text-blue-700">
                                    {po.project_info}
                                  </p>
                                )}
                                {po.item_summary && (
                                  <p className="mt-0.5 max-w-xs truncate text-[11px] text-slate-500">
                                    {po.item_summary}
                                  </p>
                                )}
                              </td>
                              <td className="px-5 py-4 align-top">
                                <div className="flex items-center gap-2.5">
                                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[11px] font-bold text-blue-700">
                                    {getInitials(po.supplier_name)}
                                  </div>
                                  <div>
                                    <p className="font-semibold text-slate-900">
                                      {po.supplier_name}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      {po.supplier_email || (
                                        <span className="italic text-slate-400">
                                          Email belum diisi
                                        </span>
                                      )}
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
                                    Follow-up {po.reminder_count}x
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
                                      onClick={() => setEmailTargetPO(po)}
                                      className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100"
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
                                    onClick={() => setDetailPO(po)}
                                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                                    title="Lihat detail PO"
                                  >
                                    <Eye className="h-4 w-4" />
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
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_-12px_rgba(15,23,42,0.08)] transition hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 to-violet-600 text-xs font-bold text-white shadow-sm">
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
                        {sup.email || "Email belum diisi"}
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
                        <span className="font-semibold text-blue-600">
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

          {/* TAB 4: EMAIL & TEMPLATE FLEKSIBEL */}
          {activeTab === "reminders" && (
            <div className="space-y-6">
              {/* Auto-email Toggle Card */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">
                      Kirim Email Otomatis Harian
                    </h2>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        settings.auto_remind_enabled
                          ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {settings.auto_remind_enabled ? "ON" : "OFF (Default)"}
                    </span>
                  </div>
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-500">
                    Saat <strong>OFF</strong>, sistem tidak mengirim email
                    diam-diam — kamu cukup klik tombol <strong>Email</strong> di
                    PO lalu pilih buka <strong>Outlook</strong> atau{" "}
                    <strong>Gmail</strong> untuk kirim manual.
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={savingSettings}
                    onClick={handleToggleAutoRemind}
                    className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      settings.auto_remind_enabled
                        ? "bg-emerald-500"
                        : "bg-slate-300"
                    }`}
                    aria-label="Toggle Email Otomatis"
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                        settings.auto_remind_enabled
                          ? "translate-x-7"
                          : "translate-x-1"
                      }`}
                    />
                  </button>

                  {settings.auto_remind_enabled && (
                    <button
                      onClick={handleRunOverdueCheck}
                      disabled={checkingAll}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          checkingAll ? "animate-spin" : ""
                        }`}
                      />
                      Kirim Sekarang
                    </button>
                  )}
                </div>
              </div>

              {/* Flexible Template Editor */}
              <form
                onSubmit={handleSaveTemplate}
                className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Editor Template Email Fleksibel
                    </h3>
                    <p className="text-xs text-slate-500">
                      Format ini otomatis terisi saat kamu buka Outlook, Gmail,
                      atau Copy Teks.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetTemplate}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Default
                  </button>
                </div>

                {/* Clickable variable chips */}
                <div className="mb-4 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-500">
                    Variabel otomatis (klik untuk tambah ke isi):
                  </span>
                  {TEMPLATE_PLACEHOLDERS.map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => setTplBody((prev) => `${prev} ${token}`)}
                      className="rounded-lg bg-blue-50 px-2 py-1 font-mono text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100"
                    >
                      {token}
                    </button>
                  ))}
                </div>

                <div className="space-y-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Subject Email
                    </label>
                    <input
                      type="text"
                      required
                      value={tplSubject}
                      onChange={(e) => setTplSubject(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-900 outline-none focus:border-blue-500 focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Isi Pesan Email
                    </label>
                    <textarea
                      rows={7}
                      required
                      value={tplBody}
                      onChange={(e) => setTplBody(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-blue-500 focus:bg-white"
                    />
                  </div>
                </div>

                <div className="mt-4 flex justify-end">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingSettings ? "Menyimpan..." : "Simpan Template"}
                  </button>
                </div>
              </form>

              {/* Logs Table */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
                <div className="border-b border-slate-100 px-6 py-4">
                  <h3 className="text-sm font-bold text-slate-900">
                    Riwayat Follow-up Email
                  </h3>
                </div>
                {logs.length === 0 ? (
                  <p className="px-6 py-8 text-center text-xs text-slate-500">
                    Belum ada riwayat email yang tercatat.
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
                                  ? "Tercatat"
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
              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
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
                  Semua data Purchase Order, status RI, template email, dan
                  riwayat follow-up tersimpan permanen di Supabase PostgreSQL.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                      <Mail className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Email Otomatis Harian
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Default OFF — kirim manual via Outlook / Gmail
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={savingSettings}
                    onClick={handleToggleAutoRemind}
                    className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      settings.auto_remind_enabled
                        ? "bg-emerald-500"
                        : "bg-slate-300"
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                        settings.auto_remind_enabled
                          ? "translate-x-7"
                          : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
                <p className="mt-4 text-xs leading-relaxed text-slate-600">
                  Status saat ini:{" "}
                  <strong>
                    {settings.auto_remind_enabled
                      ? "ON (Cron 09.00 WIB aktif)"
                      : "OFF (Kirim manual lewat Outlook / Gmail)"}
                  </strong>
                  .{" "}
                  {!emailConfigured &&
                    "Jika ingin mode ON mengirim otomatis via server, tambahkan RESEND_API_KEY di Vercel."}
                  {notifyEmail && ` CC otomatis: ${notifyEmail}.`}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-2">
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

      {/* Import Excel Modal */}
      <ImportExcelModal
        open={importOpen}
        existingPOs={pos}
        onClose={() => setImportOpen(false)}
        onImported={async ({ inserted, updated }) => {
          await refreshData();
          setActiveTab("pos");
          setFilter("outstanding");
          setToast({
            type: "success",
            text: `Import Excel selesai! ${inserted} PO baru ditambahkan, ${updated} PO diperbarui.`,
          });
        }}
      />

      {/* Email Chooser Modal (Outlook / Gmail / Default / Copy) */}
      <EmailChooserModal
        po={emailTargetPO}
        settings={settings}
        onClose={() => setEmailTargetPO(null)}
        onLogged={refreshData}
      />

      {/* PO Detail Modal */}
      <PODetailModal
        po={detailPO ? pos.find((p) => p.id === detailPO.id) || detailPO : null}
        todayYMD={todayYMD}
        onClose={() => setDetailPO(null)}
        onEmail={(po) => setEmailTargetPO(po)}
        onEdit={(po) => openEditModal(po)}
        onToggleRI={(po) => void handleToggleRI(po)}
        waUrl={detailPO ? buildWhatsAppUrl(detailPO) : null}
        busy={detailPO ? busyId === detailPO.id : false}
      />

      {/* Add / Edit PO Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-6 shadow-xl sm:rounded-2xl sm:p-7">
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
              <div className="mb-5 rounded-2xl border border-blue-100 bg-blue-50/60 p-3.5">
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-blue-800">
                  <Sparkles className="h-3.5 w-3.5" />
                  Tempel cuplikan email supplier (opsional)
                </label>
                <div className="flex gap-2">
                  <textarea
                    rows={2}
                    value={emailPaste}
                    onChange={(e) => setEmailPaste(e.target.value)}
                    placeholder="Contoh: PO HEI20263768 CV. PROHITECH sales@prohitech.co.id estimasi 12/12/2026..."
                    className="w-full rounded-xl border border-blue-200 bg-white px-3 py-2 text-xs outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={parseFromEmailText}
                    className="shrink-0 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white transition hover:bg-blue-700"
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
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 font-mono text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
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
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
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
                    placeholder="PT. SMC AUTOMATION"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Project / Customer
                  </label>
                  <input
                    type="text"
                    value={form.project_info}
                    onChange={(e) =>
                      setForm({ ...form, project_info: e.target.value })
                    }
                    placeholder="26/SPM/163 - PT. NICHIRIN"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Email Supplier (Opsional)
                  </label>
                  <input
                    type="email"
                    value={form.supplier_email}
                    onChange={(e) =>
                      setForm({ ...form, supplier_email: e.target.value })
                    }
                    placeholder="sales@supplier.co.id"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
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
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Barang / Part / Catatan
                </label>
                <textarea
                  rows={2}
                  value={form.item_summary}
                  onChange={(e) =>
                    setForm({ ...form, item_summary: e.target.value })
                  }
                  placeholder="Nama barang, qty, atau catatan pengiriman..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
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
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 font-mono text-sm outline-none transition focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-500/10"
                  />
                </div>
              )}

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
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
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
