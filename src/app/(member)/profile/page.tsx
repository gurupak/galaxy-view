import type { Metadata } from "next";
import { getSession } from "@/lib/auth/session";
import { getDashboard } from "@/lib/learn/server";
import { ProfileView } from "@/components/learn/profile-view";

export const metadata: Metadata = { title: "Profile · Galaxy View" };

export default async function ProfilePage() {
  const [session, res] = await Promise.all([getSession(), getDashboard()]);
  const name = session?.user.name ?? "Explorer";
  const email = session?.user.email ?? "";
  if (!res.ok) {
    return (
      <div className="pt-8">
        <h1 className="text-3xl font-light text-white">{name}</h1>
        <p className="mt-3 text-white/60">{res.detail || "Your profile couldn't be loaded right now. Please refresh in a moment."}</p>
      </div>
    );
  }
  return <ProfileView initial={res.data} name={name} email={email} />;
}
