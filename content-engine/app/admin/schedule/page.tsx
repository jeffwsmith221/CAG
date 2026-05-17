import { prisma } from "@/lib/db";
import { AdminShell } from "@/components/admin/shell";
import { ScheduleCalendar } from "./schedule-calendar";

export const dynamic = "force-dynamic";

export default async function SchedulePage() {
  const pendingApprovals = await prisma.contentItem.count({
    where: { status: "ready" },
  });
  return (
    <AdminShell pendingApprovals={pendingApprovals}>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
        <ScheduleCalendar />
      </main>
    </AdminShell>
  );
}
