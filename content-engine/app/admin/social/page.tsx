import { prisma } from "@/lib/db";
import { AdminShell } from "@/components/admin/shell";
import { isUploadPostStubMode } from "@/lib/integrations/uploadPost";
import { SocialAccounts } from "./social-accounts";

export const dynamic = "force-dynamic";

export default async function SocialAccountsPage() {
  const pendingApprovals = await prisma.contentItem.count({
    where: { status: "ready" },
  });
  const stubMode = isUploadPostStubMode();
  return (
    <AdminShell pendingApprovals={pendingApprovals}>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
        <SocialAccounts stubMode={stubMode} />
      </main>
    </AdminShell>
  );
}
