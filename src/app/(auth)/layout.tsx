import { redirect } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { getSession } from "@/lib/auth/session";

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  if (await getSession()) redirect("/dashboard");
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[#030407]">
      <div className="pointer-events-none absolute -left-40 top-1/3 size-[640px] rounded-full bg-[radial-gradient(circle,rgba(255,170,80,0.35),rgba(255,120,40,0.08)_45%,transparent_70%)] blur-2xl" />
      <div className="pointer-events-none absolute inset-0 opacity-40 [background-image:radial-gradient(1px_1px_at_20%_30%,white,transparent),radial-gradient(1px_1px_at_70%_20%,white,transparent),radial-gradient(1px_1px_at_85%_65%,white,transparent),radial-gradient(1px_1px_at_40%_80%,white,transparent),radial-gradient(1px_1px_at_60%_50%,white,transparent)]" />
      <SiteHeader />
      <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-16">{children}</main>
    </div>
  );
}
