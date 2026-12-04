import { redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { LiveToasts } from "@/components/learn/live-toasts";
import { getSession } from "@/lib/auth/session";

// Second check behind proxy.ts: never trust the cookie's presence alone.
export default async function MemberLayout({ children }: LayoutProps<"/">) {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return (
    <div className="min-h-dvh overflow-y-auto bg-[#030407]">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 pb-16 sm:px-8">{children}</main>
      <LiveToasts />
    </div>
  );
}
