import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import {
  getAppSettings,
  isSupabaseConfigured,
  listPurchaseOrders,
  listReminderLogs,
} from "@/lib/db";
import DashboardClient from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) {
    redirect("/");
  }

  const [pos, logs, settings] = await Promise.all([
    listPurchaseOrders(),
    listReminderLogs(30),
    getAppSettings(),
  ]);

  return (
    <DashboardClient
      user={session}
      initialPOs={pos}
      initialLogs={logs}
      initialSettings={settings}
      storageMode={isSupabaseConfigured() ? "supabase" : "local"}
      emailConfigured={Boolean(process.env.RESEND_API_KEY)}
      notifyEmail={process.env.NOTIFY_EMAIL || null}
    />
  );
}
