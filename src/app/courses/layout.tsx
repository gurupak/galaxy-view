import { SiteHeader } from "@/components/site-header";
import { LiveToasts } from "@/components/learn/live-toasts";
import { getSession } from "@/lib/auth/session";

// Public: guests see the catalogue and take the preview lesson; members get everything.
export default async function CoursesLayout({ children }: LayoutProps<"/courses">) {
  const session = await getSession();
  return (
    <div className="h-dvh overflow-y-auto bg-[#030407] [scrollbar-width:thin]">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 pb-16 sm:px-8">{children}</main>
      {session && <LiveToasts />}
    </div>
  );
}
