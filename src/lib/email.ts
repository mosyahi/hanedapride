import { Resend } from "resend";
import { renderEmailTemplate } from "./emailTemplate";
import type { AppSettings, PurchaseOrder } from "./types";

export interface EmailReminderResult {
  status: "sent" | "simulated" | "failed";
  message: string;
  subject: string;
  bodyText: string;
  mailtoUrl: string;
}

export async function sendReminderEmail(
  po: PurchaseOrder,
  settings?: Partial<AppSettings>
): Promise<EmailReminderResult> {
  const { subject, bodyText, mailtoUrl } = renderEmailTemplate(po, settings);

  if (!po.supplier_email?.trim()) {
    return {
      status: "failed",
      message: "Email supplier belum diisi pada PO ini.",
      subject,
      bodyText,
      mailtoUrl,
    };
  }

  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail =
    process.env.RESEND_FROM_EMAIL || "POTrack <onboarding@resend.dev>";
  const ccEmail = process.env.NOTIFY_EMAIL || undefined;

  if (!apiKey) {
    return {
      status: "simulated",
      message:
        "Mode simulasi (RESEND_API_KEY belum diisi). Pengingat dicatat & siap kirim via Outlook/Gmail.",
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
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat kirim email.",
      subject,
      bodyText,
      mailtoUrl,
    };
  }
}
