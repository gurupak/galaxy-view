import type { Metadata } from "next";
import { getSession } from "@/lib/auth/session";
import { getDashboard } from "@/lib/learn/server";
import { DashboardView } from "@/components/learn/dashboard-view";

export const metadata: Metadata = { title: "Dashboard · Galaxy View" };

export default async function DashboardPage() {
  const [session, res] = await Promise.all([getSession(), getDashboard()]);
  const name = session?.user.name ?? "explorer";
  if (!res.ok) {
    return (
      <div className="pt-8">
        <h1 className="text-3xl font-light text-white">Welcome aboard, {name}.</h1>
        <p className="mt-3 text-white/60">{res.detail || "Your progress couldn't be loaded right now. Please refresh in a moment."}</p>
      </div>
    );
  }
  return <DashboardView initial={res.data} name={name} />;
}
