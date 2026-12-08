import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  addReminderLog,
  getAppSettings,
  getPurchaseOrderById,
  updatePurchaseOrder,
} from "@/lib/db";
import { sendReminderEmail } from "@/lib/email";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const po = await getPurchaseOrderById(id);
    if (!po) {
      return NextResponse.json({ error: "PO tidak ditemukan." }, { status: 404 });
    }

    let channel: string | undefined;
    try {
      const body = (await request.json()) as { channel?: string };
      channel = body.channel;
    } catch {
      // optional body
    }

    const now = new Date().toISOString();

    // If user chose Outlook / Gmail / Mailto / Copy, just log the manual follow-up cleanly
    if (channel && ["outlook", "gmail", "mailto", "copy"].includes(channel)) {
      const updated = await updatePurchaseOrder(po.id, {
        last_reminded_at: now,
        reminder_count: (po.reminder_count || 0) + 1,
      });

      const labelMap: Record<string, string> = {
        outlook: "Dibuka di Outlook untuk kirim manual",
        gmail: "Dibuka di Gmail untuk kirim manual",
        mailto: "Dibuka di aplikasi email default",
        copy: "Teks email disalin ke clipboard",
      };

      const log = await addReminderLog({
        po_id: po.id,
        po_number: po.po_number,
        supplier_name: po.supplier_name,
        supplier_email: po.supplier_email || "-",
        status: "sent",
        trigger_type: "manual",
        message: labelMap[channel] || "Follow-up email manual",
      });

      return NextResponse.json({ po: updated, log });
    }

    // Otherwise send via Resend using saved template
    const settings = await getAppSettings();
    const result = await sendReminderEmail(po, settings);

    const updated = await updatePurchaseOrder(po.id, {
      last_reminded_at: now,
      reminder_count: (po.reminder_count || 0) + 1,
    });

    const log = await addReminderLog({
      po_id: po.id,
      po_number: po.po_number,
      supplier_name: po.supplier_name,
      supplier_email: po.supplier_email || "-",
      status: result.status,
      trigger_type: "manual",
      message: result.message,
    });

    return NextResponse.json({
      po: updated,
      log,
      result,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengirim email pengingat.",
      },
      { status: 500 }
    );
  }
}
