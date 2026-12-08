import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  addReminderLog,
  getAppSettings,
  listPurchaseOrders,
  updatePurchaseOrder,
} from "@/lib/db";
import { sendReminderEmail } from "@/lib/email";

async function runOverdueReminders(triggerType: "cron" | "manual") {
  const settings = await getAppSettings();

  if (!settings.auto_remind_enabled) {
    return {
      skipped: true,
      reason:
        "Email otomatis sedang OFF. Aktifkan di menu Pengaturan jika ingin mengirim otomatis.",
      checked: 0,
      reminded: 0,
      processed: [],
    };
  }

  const pos = await listPurchaseOrders();
  const today = new Date().toISOString().slice(0, 10);
  const nowMs = Date.now();
  const oneDayMs = 1000 * 60 * 60 * 20;

  const targets = pos.filter((po) => {
    if (po.ri_status !== "outstanding") return false;
    if (!po.auto_remind) return false;
    if (!po.supplier_email?.trim()) return false;
    if (po.eta_date > today) return false;

    if (po.last_reminded_at) {
      const lastMs = new Date(po.last_reminded_at).getTime();
      if (!Number.isNaN(lastMs) && nowMs - lastMs < oneDayMs) {
        return false;
      }
    }
    return true;
  });

  const processed: Array<{
    po_number: string;
    supplier_email: string;
    status: string;
    message: string;
  }> = [];

  for (const po of targets) {
    const result = await sendReminderEmail(po, settings);
    const now = new Date().toISOString();

    await updatePurchaseOrder(po.id, {
      last_reminded_at: now,
      reminder_count: (po.reminder_count || 0) + 1,
    });

    await addReminderLog({
      po_id: po.id,
      po_number: po.po_number,
      supplier_name: po.supplier_name,
      supplier_email: po.supplier_email,
      status: result.status,
      trigger_type: triggerType,
      message: result.message,
    });

    processed.push({
      po_number: po.po_number,
      supplier_email: po.supplier_email,
      status: result.status,
      message: result.message,
    });
  }

  return {
    skipped: false,
    checked: pos.length,
    reminded: processed.length,
    processed,
  };
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await runOverdueReminders("cron");
    return NextResponse.json(summary);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menjalankan cron pengingat.",
      },
      { status: 500 }
    );
  }
}

export async function POST() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await runOverdueReminders("manual");
    return NextResponse.json(summary);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal menjalankan cek pengingat.",
      },
      { status: 500 }
    );
  }
}
