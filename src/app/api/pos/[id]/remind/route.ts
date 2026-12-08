import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  addReminderLog,
  getPurchaseOrderById,
  updatePurchaseOrder,
} from "@/lib/db";
import { sendReminderEmail } from "@/lib/email";

export async function POST(
  _request: Request,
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

    const result = await sendReminderEmail(po);
    const now = new Date().toISOString();

    const updated = await updatePurchaseOrder(po.id, {
      last_reminded_at: now,
      reminder_count: (po.reminder_count || 0) + 1,
    });

    const log = await addReminderLog({
      po_id: po.id,
      po_number: po.po_number,
      supplier_name: po.supplier_name,
      supplier_email: po.supplier_email,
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
