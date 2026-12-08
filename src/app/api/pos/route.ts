import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  createPurchaseOrder,
  getAppSettings,
  isSupabaseConfigured,
  listPurchaseOrders,
  listReminderLogs,
} from "@/lib/db";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [pos, logs, settings] = await Promise.all([
      listPurchaseOrders(),
      listReminderLogs(30),
      getAppSettings(),
    ]);
    return NextResponse.json({
      pos,
      logs,
      settings,
      storage: isSupabaseConfigured() ? "supabase" : "local",
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal memuat data PO.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      po_number?: string;
      supplier_name?: string;
      supplier_email?: string;
      supplier_phone?: string;
      project_info?: string;
      item_summary?: string;
      eta_date?: string;
      auto_remind?: boolean;
    };

    if (
      !body.po_number?.trim() ||
      !body.supplier_name?.trim() ||
      !body.eta_date?.trim()
    ) {
      return NextResponse.json(
        {
          error:
            "No. PO, Nama Supplier, dan Estimasi Kedatangan (ETA) wajib diisi.",
        },
        { status: 400 }
      );
    }

    const po = await createPurchaseOrder({
      po_number: body.po_number,
      supplier_name: body.supplier_name,
      supplier_email: body.supplier_email || "",
      supplier_phone: body.supplier_phone || null,
      project_info: body.project_info || "",
      item_summary: body.item_summary || "",
      eta_date: body.eta_date,
      auto_remind: body.auto_remind ?? true,
      created_by: session.username,
    });

    return NextResponse.json({ po }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal menambahkan PO.",
      },
      { status: 500 }
    );
  }
}
