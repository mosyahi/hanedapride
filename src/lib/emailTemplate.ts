import type { AppSettings, PurchaseOrder } from "./types";

export const DEFAULT_EMAIL_SUBJECT_TEMPLATE =
  "Follow Up Kedatangan PO {po_number} - {supplier_name}";

export const DEFAULT_EMAIL_BODY_TEMPLATE = [
  "Halo Tim {supplier_name},",
  "",
  "Izin follow up untuk pesanan berikut yang masih outstanding (belum tercatat masuk Receiving Input):",
  "- Nomor PO: {po_number}",
  "- Project: {project}",
  "- Barang / Part: {item_summary}",
  "- Estimasi Kedatangan (ETA): {eta_date}",
  "",
  "Mohon bantuannya untuk update jadwal kedatangan atau nomor resi pengiriman terbaru ya.",
  "",
  "Terima kasih banyak.",
].join("\n");

export function getDefaultSettings(): AppSettings {
  return {
    auto_remind_enabled: false,
    email_subject_template: DEFAULT_EMAIL_SUBJECT_TEMPLATE,
    email_body_template: DEFAULT_EMAIL_BODY_TEMPLATE,
    updated_at: new Date().toISOString(),
  };
}

function applyPlaceholders(template: string, po: PurchaseOrder): string {
  return template
    .replaceAll("{po_number}", po.po_number || "-")
    .replaceAll("{supplier_name}", po.supplier_name || "-")
    .replaceAll("{eta_date}", po.eta_date || "-")
    .replaceAll("{item_summary}", po.item_summary || "-")
    .replaceAll("{project}", po.project_info || "-");
}

export function renderEmailTemplate(
  po: PurchaseOrder,
  settings?: Partial<AppSettings>
) {
  const subjectTpl =
    settings?.email_subject_template || DEFAULT_EMAIL_SUBJECT_TEMPLATE;
  const bodyTpl = settings?.email_body_template || DEFAULT_EMAIL_BODY_TEMPLATE;

  const subject = applyPlaceholders(subjectTpl, po);
  const bodyText = applyPlaceholders(bodyTpl, po);
  const to = po.supplier_email || "";

  const mailtoUrl = `mailto:${encodeURIComponent(
    to
  )}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
    bodyText
  )}`;

  const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
    to
  )}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyText)}`;

  const outlookWebUrl = `https://outlook.office.com/mail/deeplink/compose?to=${encodeURIComponent(
    to
  )}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
    bodyText
  )}`;

  return {
    subject,
    bodyText,
    mailtoUrl,
    gmailUrl,
    outlookWebUrl,
  };
}
