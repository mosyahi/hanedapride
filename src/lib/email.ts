import { Resend } from "resend";
import type { PurchaseOrder } from "./types";

export interface EmailReminderResult {
  status: "sent" | "simulated" | "failed";
  message: string;
  subject: string;
  bodyText: string;
  mailtoUrl: string;
}

export function buildReminderEmailContent(po: PurchaseOrder) {
  const subject = `Follow Up Kedatangan PO ${po.po_number} - ${po.supplier_name}`;
  const bodyText = [
    `Halo Tim ${po.supplier_name},`,
    "",
    `Izin follow up untuk pesanan berikut yang belum tercatat masuk (Receiving Input / masih outstanding):`,
    `- Nomor PO: ${po.po_number}`,
    `- Barang / Catatan: ${po.item_summary || "-"}`,
    `- Estimasi Kedatangan (ETA): ${po.eta_date}`,
    "",
    `Mohon bantuannya untuk update jadwal kedatangan atau nomor resi pengiriman terbaru ya.`,
    "",
    `Terima kasih banyak.`,
  ].join("\n");

  const mailtoUrl = `mailto:${encodeURIComponent(
    po.supplier_email
  )}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
    bodyText
  )}`;

  return { subject, bodyText, mailtoUrl };
}

export async function sendReminderEmail(
  po: PurchaseOrder
): Promise<EmailReminderResult> {
  const { subject, bodyText, mailtoUrl } = buildReminderEmailContent(po);
  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail =
    process.env.RESEND_FROM_EMAIL || "POTrack <onboarding@resend.dev>";
  const ccEmail = process.env.NOTIFY_EMAIL || undefined;

  if (!apiKey) {
    return {
      status: "simulated",
      message:
        "Mode simulasi (RESEND_API_KEY belum diisi). Pengingat dicatat & siap kirim via email.",
      subject,
      bodyText,
      mailtoUrl,
    };
  }

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: fromEmail,
      to: [po.supplier_email],
      cc: ccEmail ? [ccEmail] : undefined,
      subject,
      text: bodyText,
    });

    if (error) {
      return {
        status: "failed",
        message: error.message || "Gagal mengirim email via Resend.",
        subject,
        bodyText,
        mailtoUrl,
      };
    }

    return {
      status: "sent",
      message: `Email pengingat terkirim ke ${po.supplier_email}`,
      subject,
      bodyText,
      mailtoUrl,
    };
  } catch (err) {
    return {
      status: "failed",
      message:
        err instanceof Error ? err.message : "Terjadi kesalahan saat kirim email.",
      subject,
      bodyText,
      mailtoUrl,
    };
  }
}
