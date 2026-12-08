"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import {
  parsePurchaseExcelFiles,
  type ExcelParseReport,
} from "@/lib/excelParser";
import type { ParsedExcelPO, PurchaseOrder } from "@/lib/types";

interface Props {
  open: boolean;
  existingPOs: PurchaseOrder[];
  onClose: () => void;
  onImported: (summary: { inserted: number; updated: number }) => Promise<void>;
}

export default function ImportExcelModal({
  open,
  existingPOs,
  onClose,
  onImported,
}: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [report, setReport] = useState<ExcelParseReport | null>(null);
  const [items, setItems] = useState<ParsedExcelPO[]>([]);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setParsing(true);
    try {
      const files = Array.from(fileList);
      const parsed = await parsePurchaseExcelFiles(files, existingPOs);
      setReport(parsed);
      setItems(parsed.outstandingPOs);
    } catch {
      setError("Gagal membaca file Excel. Pastikan format .xlsx / .xls valid.");
    } finally {
      setParsing(false);
    }
  }

  function updateItem(idx: number, patch: Partial<ParsedExcelPO>) {
    setItems((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  }

  function removeItem(idx: number) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleConfirmImport() {
    if (items.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/pos/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const data = (await res.json()) as {
        inserted?: number;
        updated?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan data import.");
        setSaving(false);
        return;
      }
      await onImported({
        inserted: data.inserted || 0,
        updated: data.updated || 0,
      });
      setReport(null);
      setItems([]);
      onClose();
    } catch {
      setError("Terjadi kesalahan jaringan saat menyimpan.");
    } finally {
      setSaving(false);
    }
  }

  function resetAndClose() {
    setReport(null);
    setItems([]);
    setError(null);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Import Excel Purchase Part
              </h2>
              <p className="text-xs text-slate-500">
                Upload 1 atau banyak file .xlsx sekaligus — otomatis ambil yang
                Outstanding &gt; 0.
              </p>
            </div>
          </div>
          <button
            onClick={resetAndClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {/* Dropzone */}
          <div
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFiles(e.dataTransfer.files);
            }}
            className="cursor-pointer rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 px-6 py-8 text-center transition hover:border-indigo-400 hover:bg-indigo-50/70"
          >
            <input
              ref={inputRef}
              type="file"
              multiple
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => void handleFiles(e.target.files)}
            />
            <UploadCloud className="mx-auto h-9 w-9 text-indigo-500" />
            <p className="mt-2.5 text-sm font-semibold text-slate-800">
              {parsing
                ? "Membaca file Excel..."
                : "Klik atau tarik (drag & drop) file Excel ke sini"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Bisa langsung pilih 10+ file Excel Purchase Part / Incoming
              sekaligus. Nilai rumus link otomatis terbaca.
            </p>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {/* Parse Report Summary */}
          {report && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-3 text-slate-600">
                  <span>
                    File: <strong className="text-slate-900">{report.filesProcessed}</strong>
                  </span>
                  <span>
                    Baris dicek: <strong className="text-slate-900">{report.rowsScanned}</strong>
                  </span>
                  <span>
                    PO Outstanding:{" "}
                    <strong className="text-indigo-600">{items.length}</strong>
                  </span>
                  <span>
                    Selesai (0) dilewati:{" "}
                    <strong className="text-emerald-600">
                      {report.skippedCompletedRows}
                    </strong>
                  </span>
                </div>
              </div>

              {report.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
                  {report.warnings.map((w, i) => (
                    <p key={i}>• {w}</p>
                  ))}
                </div>
              )}

              {items.length === 0 ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 py-8 text-center">
                  <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-600" />
                  <p className="mt-2 text-sm font-semibold text-emerald-900">
                    Tidak ada PO yang masih Outstanding!
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-700">
                    Semua baris dengan nomor PO di file tersebut sudah memiliki
                    Outstanding = 0.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700">
                    Preview PO Outstanding ({items.length} PO) — bisa lengkapi
                    ETA / Email sebelum simpan:
                  </p>
                  {items.map((item, idx) => (
                    <div
                      key={`${item.po_number}-${idx}`}
                      className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-900">
                              {item.po_number}
                            </span>
                            <span className="text-xs font-semibold text-slate-800">
                              {item.supplier_name}
                            </span>
                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                              {item.part_count} part · Out:{" "}
                              {item.total_outstanding_qty}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500">
                            Project: {item.project_info}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">
                            {item.item_summary}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(idx)}
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Hapus dari daftar import"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                            Estimasi (ETA)
                          </label>
                          <input
                            type="date"
                            value={item.eta_date}
                            onChange={(e) =>
                              updateItem(idx, { eta_date: e.target.value })
                            }
                            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                            Email Supplier (Opsional)
                          </label>
                          <input
                            type="email"
                            value={item.supplier_email}
                            onChange={(e) =>
                              updateItem(idx, {
                                supplier_email: e.target.value,
                              })
                            }
                            placeholder="sales@supplier.co.id"
                            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                            No. WA (Opsional)
                          </label>
                          <input
                            type="text"
                            value={item.supplier_phone}
                            onChange={(e) =>
                              updateItem(idx, {
                                supplier_phone: e.target.value,
                              })
                            }
                            placeholder="0812xxxxxxxx"
                            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4">
          <button
            type="button"
            onClick={resetAndClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Tutup
          </button>
          <button
            type="button"
            disabled={items.length === 0 || saving}
            onClick={handleConfirmImport}
            className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:from-indigo-500 hover:to-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving
              ? "Menyimpan..."
              : `Simpan ${items.length} PO ke POTrack`}
          </button>
        </div>
      </div>
    </div>
  );
}
