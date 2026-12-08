import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { deletePurchaseOrder, updatePurchaseOrder } from "@/lib/db";
import type { RIStatus } from "@/lib/types";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const body = (await request.json()) as {
      po_number?: string;
      supplier_name?: string;
      supplier_email?: string;
      supplier_phone?: string | null;
      project_info?: string;
      item_summary?: string;
      eta_date?: string;
      ri_status?: RIStatus;
      ri_number?: string | null;
      auto_remind?: boolean;
    };

    const updated = await updatePurchaseOrder(id, body);
    if (!updated) {
      return NextResponse.json({ error: "PO tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json({ po: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal memperbarui PO.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const ok = await deletePurchaseOrder(id);
    if (!ok) {
      return NextResponse.json({ error: "PO tidak ditemukan." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal menghapus PO.",
      },
      { status: 500 }
    );
  }
}
