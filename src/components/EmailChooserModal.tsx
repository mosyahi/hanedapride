"use client";

import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink, Mail, Send, X } from "lucide-react";
import { renderEmailTemplate } from "@/lib/emailTemplate";
import type { AppSettings, PurchaseOrder } from "@/lib/types";

interface Props {
  po: PurchaseOrder | null;
  settings: AppSettings;
  onClose: () => void;
  onLogged: () => Promise<void>;
}

export default function EmailChooserModal({
  po,
  settings,
  onClose,
  onLogged,
}: Props) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (po) {
      const rendered = renderEmailTemplate(po, settings);
      setSubject(rendered.subject);
      setBody(rendered.bodyText);
      setCopied(false);
    }
  }, [po, settings]);

  if (!po) return null;

  const to = po.supplier_email || "";
  const outlookWebUrl = `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(
    to
  )}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
    to
  )}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const mailtoUrl = `mailto:${encodeURIComponent(
    to
  )}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  async function logChannel(channel: "outlook" | "gmail" | "mailto" | "copy") {
    if (!po) return;
    try {
      await fetch(`/api/pos/${po.id}/remind`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel }),
      });
      await onLogged();
    } catch {
      // ignore logging error so user flow is never blocked
    }
  }

  async function handleCopy() {
    const fullText = `To: ${to || "-"}\nSubject: ${subject}\n\n${body}`;
    await navigator.clipboard.writeText(fullText);
    setCopied(true);
    await logChannel("copy");
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-6 shadow-xl sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700">
              <Mail className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Follow-up Email Supplier
              </h2>
              <p className="text-xs text-slate-500">
                {po.po_number} &middot; {po.supplier_name}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-slate-500">Kepada: </span>
            <span className="font-medium text-slate-900">
              {to || "(Email supplier belum diisi — bisa isi di Outlook/Gmail)"}
            </span>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Subject Email
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/10"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Isi Pesan (bisa diedit sebelum buka Outlook/Gmail)
            </label>
            <textarea
              rows={7}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/10"
            />
          </div>
        </div>

        <div className="mt-5 space-y-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Pilih Aplikasi untuk Kirim Manual
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <a
              href={outlookWebUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => void logChannel("outlook")}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#0078D4] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0066B5]"
            >
              <Send className="h-3.5 w-3.5" />
              Buka di Outlook Web
              <ExternalLink className="h-3 w-3 opacity-80" />
            </a>

            <a
              href={gmailUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => void logChannel("gmail")}
              className="flex items-center justify-center gap-2 rounded-xl bg-[#EA4335] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#D33426]"
            >
              <Mail className="h-3.5 w-3.5" />
              Buka di Gmail
              <ExternalLink className="h-3 w-3 opacity-80" />
            </a>

            <a
              href={mailtoUrl}
              onClick={() => void logChannel("mailto")}
              className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Mail className="h-3.5 w-3.5 text-slate-500" />
              App Outlook / Mail Laptop
            </a>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Teks Tersalin!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Teks Email
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
