import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getAppSettings, updateAppSettings } from "@/lib/db";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const settings = await getAppSettings();
    return NextResponse.json({ settings });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal memuat pengaturan.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      auto_remind_enabled?: boolean;
      email_subject_template?: string;
      email_body_template?: string;
    };

    const settings = await updateAppSettings({
      auto_remind_enabled: body.auto_remind_enabled,
      email_subject_template: body.email_subject_template,
      email_body_template: body.email_body_template,
    });

    return NextResponse.json({ settings });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Gagal menyimpan pengaturan.",
      },
      { status: 500 }
    );
  }
}
