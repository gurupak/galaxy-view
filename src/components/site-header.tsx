import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getSession } from "@/lib/auth/session";
import { signOutAction } from "@/lib/auth/actions";

export async function SiteHeader() {
  const session = await getSession();
  return (
    <header className="relative z-20 flex items-center justify-between px-4 py-4 sm:px-8 sm:py-6">
      <Link href="/" className="group flex items-center gap-3">
        <span className="relative grid size-7 place-items-center">
          <span className="absolute inset-0 rounded-full border border-primary/50" />
          <span className="absolute inset-[5px] rounded-full border border-primary/30" />
          <span className="size-2 rounded-full bg-primary shadow-[0_0_12px_3px] shadow-primary/60" />
        </span>
        <span className="font-mono text-xs uppercase tracking-[0.4em] text-white/80 group-hover:text-white">Galaxy View</span>
      </Link>
      <nav className="flex items-center gap-1 sm:gap-2">
        <Button asChild variant="ghost" size="sm" className="hidden text-white/70 sm:inline-flex">
          <Link href="/explore">Explore</Link>
        </Button>
        <Button asChild variant="ghost" size="sm" className="hidden text-white/70 sm:inline-flex">
          <Link href="/courses">Courses</Link>
        </Button>
        {session ? (
          <>
            <Button asChild variant="ghost" size="sm" className="text-white/70">
              <Link href="/dashboard">Dashboard</Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="hidden text-white/70 sm:inline-flex">
              <Link href="/profile">Profile</Link>
            </Button>
            <form action={signOutAction}>
              <Button variant="outline" size="sm">Sign out</Button>
            </form>
          </>
        ) : (
          <>
            <Button asChild variant="ghost" size="sm" className="text-white/70">
              <Link href="/sign-in">Sign in</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/sign-up">Sign up free</Link>
            </Button>
          </>
        )}
      </nav>
    </header>
  );
}
