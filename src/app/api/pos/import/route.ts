import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { bulkUpsertPurchaseOrders } from "@/lib/db";
import type { ParsedExcelPO } from "@/lib/types";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { items?: ParsedExcelPO[] };
    const items = Array.isArray(body.items) ? body.items : [];

    if (items.length === 0) {
      return NextResponse.json(
        { error: "Tidak ada data PO untuk diimport." },
        { status: 400 }
      );
    }

    const result = await bulkUpsertPurchaseOrders(items, session.username);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengimport data Excel.",
      },
      { status: 500 }
    );
  }
}
