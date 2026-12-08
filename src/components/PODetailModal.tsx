"use client";

import {
  Calendar,
  CheckCircle2,
  Edit3,
  Mail,
  MessageCircle,
  Package,
  Undo2,
  X,
} from "lucide-react";
import type { PurchaseOrder } from "@/lib/types";

interface Props {
  po: PurchaseOrder | null;
  todayYMD: string;
  onClose: () => void;
  onEmail: (po: PurchaseOrder) => void;
  onEdit: (po: PurchaseOrder) => void;
  onToggleRI: (po: PurchaseOrder) => void;
  waUrl: string | null;
  busy?: boolean;
}

function formatDateID(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(y, m - 1, d));
}

function formatIDR(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

function getDayDiff(etaYMD: string, todayYMD: string): number {
  const [ey, em, ed] = etaYMD.split("-").map(Number);
  const [ty, tm, td] = todayYMD.split("-").map(Number);
  const eta = Date.UTC(ey, em - 1, ed);
  const today = Date.UTC(ty, tm - 1, td);
  return Math.round((eta - today) / (1000 * 60 * 60 * 24));
}

export default function PODetailModal({
  po,
  todayYMD,
  onClose,
  onEmail,
  onEdit,
  onToggleRI,
  waUrl,
  busy,
}: Props) {
  if (!po) return null;

  const isReceived = po.ri_status === "received";
  const dayDiff = getDayDiff(po.eta_date, todayYMD);
  const items = Array.isArray(po.items) ? po.items : [];
  const totalOutQty = items.reduce((sum, it) => sum + (it.outstanding || 0), 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-sm font-bold text-slate-900">
                {po.po_number}
              </span>
              {isReceived ? (
                <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Sudah RI{po.ri_number ? ` · ${po.ri_number}` : ""}
                </span>
              ) : dayDiff < 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                  Telat {Math.abs(dayDiff)} hari
                </span>
              ) : dayDiff === 0 ? (
                <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  ETA Hari Ini
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 ring-1 ring-inset ring-blue-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                  On-Track (H-{dayDiff})
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs font-medium text-slate-600">
              {po.project_info || "Tanpa info project"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Meta Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Supplier
              </p>
              <p className="mt-1 text-xs font-semibold text-slate-900">
                {po.supplier_name}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                {po.supplier_email || "Email belum diisi"}
              </p>
              {po.supplier_phone && (
                <p className="mt-0.5 text-[11px] text-slate-500">
                  WA: {po.supplier_phone}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Jadwal
              </p>
              <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                ETA: {formatDateID(po.eta_date)}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Tgl PO: {po.po_date ? formatDateID(po.po_date) : "—"}
              </p>
              {po.reminder_count > 0 && (
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Follow-up: {po.reminder_count}x
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Nilai &amp; Jumlah Item
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                {po.total_amount && po.total_amount > 0
                  ? formatIDR(po.total_amount)
                  : "—"}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {items.length > 0
                  ? `${items.length} item · Total Out: ${totalOutQty}`
                  : "Input manual / ringkasan teks"}
              </p>
            </div>
          </div>

          {/* Itemized Table */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Package className="h-3.5 w-3.5 text-slate-500" />
                Rincian Part Outstanding
              </h3>
              {items.length > 0 && (
                <span className="text-[11px] text-slate-500">
                  {items.length} baris item
                </span>
              )}
            </div>

            {items.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-3.5 py-2.5">Part Number</th>
                      <th className="px-3.5 py-2.5">Part Name</th>
                      <th className="px-3.5 py-2.5 text-right">Out / Qty</th>
                      <th className="px-3.5 py-2.5 text-right">Amount</th>
                      <th className="px-3.5 py-2.5">MAT NO</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {items.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70">
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] font-medium text-slate-800">
                          {it.part_number || "—"}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <p className="font-medium text-slate-900">
                            {it.part_name}
                          </p>
                          {(it.maker || it.status) && (
                            <p className="mt-0.5 text-[10px] text-slate-500">
                              {[it.maker, it.status].filter(Boolean).join(" · ")}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 text-right tabular-nums">
                          <span className="font-semibold text-slate-900">
                            {it.outstanding}
                          </span>
                          <span className="text-slate-400">/{it.qty}</span>
                          {it.unit ? (
                            <span className="ml-1 text-[10px] font-medium text-slate-500">
                              {it.unit}
                            </span>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 text-right font-mono text-[11px] text-slate-700">
                          {it.amount && it.amount > 0
                            ? formatIDR(it.amount)
                            : "—"}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] text-slate-500">
                          {it.mat_no || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs leading-relaxed text-slate-700">
                <p>{po.item_summary || "Tidak ada deskripsi item."}</p>
                <p className="mt-2 text-[11px] text-slate-400">
                  Tip: Upload ulang file Excel Work Order agar rincian Part
                  Number, Qty, Harga, dan MAT NO tersimpan terpisah per kolom.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(po);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Edit3 className="h-3.5 w-3.5 text-slate-500" />
            Edit PO
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {!isReceived && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEmail(po);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                <Mail className="h-3.5 w-3.5" />
                Email Supplier
              </button>
            )}
            {!isReceived && waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WA Supplier
              </a>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => onToggleRI(po)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                isReceived
                  ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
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
                  Tandai Sudah RI
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
