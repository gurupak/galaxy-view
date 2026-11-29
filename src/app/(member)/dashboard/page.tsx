import { getSession } from "@/lib/auth/session";
import { MemberPlaceholder } from "@/components/member-placeholder";

export default async function DashboardPage() {
  const session = await getSession();
  return (
    <MemberPlaceholder
      eyebrow="Dashboard"
      title={`Welcome aboard, ${session?.user.name ?? "explorer"}.`}
      description="Your course progress, streak, XP and badges will live here, updated live as you learn."
      items={["Course progress and next lesson", "XP, level and streak", "Badge shelf", "Recent activity"]}
    />
  );
}
