export type RIStatus = "outstanding" | "received";

export interface POItemDetail {
  part_number: string;
  part_name: string;
  maker?: string;
  qty: number;
  unit?: string;
  outstanding: number;
  price?: number;
  amount?: number;
  mat_no?: string;
  status?: string;
}

export interface PurchaseOrder {
  id: string;
  po_number: string;
  supplier_name: string;
  supplier_email: string;
  supplier_phone: string | null;
  project_info: string;
  item_summary: string;
  eta_date: string; // YYYY-MM-DD
  po_date?: string | null; // YYYY-MM-DD (Process Date / Tanggal PO)
  total_amount?: number;
  items?: POItemDetail[];
  ri_status: RIStatus;
  ri_number: string | null;
  ri_input_at: string | null;
  last_reminded_at: string | null;
  reminder_count: number;
  auto_remind: boolean;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ReminderLog {
  id: string;
  po_id: string;
  po_number: string;
  supplier_name: string;
  supplier_email: string;
  status: "sent" | "simulated" | "failed";
  trigger_type: "manual" | "cron";
  message: string;
  sent_at: string;
}

export interface AppSettings {
  auto_remind_enabled: boolean;
  email_subject_template: string;
  email_body_template: string;
  updated_at: string;
}

export interface SessionUser {
  username: string;
  displayName: string;
  role: string;
}

export interface ParsedExcelPO {
  po_number: string;
  supplier_name: string;
  supplier_email: string;
  supplier_phone: string;
  project_info: string;
  item_summary: string;
  eta_date: string;
  eta_from_excel?: boolean;
  process_date?: string | null;
  total_amount?: number;
  mat_numbers?: string[];
  items?: POItemDetail[];
  part_count: number;
  total_outstanding_qty: number;
  source_file: string;
}
