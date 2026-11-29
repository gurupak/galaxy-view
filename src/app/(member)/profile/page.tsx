import { getSession } from "@/lib/auth/session";
import { MemberPlaceholder } from "@/components/member-placeholder";

export default async function ProfilePage() {
  const session = await getSession();
  return (
    <MemberPlaceholder
      eyebrow="Profile"
      title={session?.user.name ?? "Your profile"}
      description={`Signed in as ${session?.user.email ?? ""}. Your title, home planet, badges and settings will live here.`}
      items={["Display name and avatar", "Home planet", "Title and badges", "Units, voice and reduced motion"]}
    />
  );
}
