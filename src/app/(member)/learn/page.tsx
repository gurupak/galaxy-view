import { MemberPlaceholder } from "@/components/member-placeholder";

export default function LearnPage() {
  return (
    <MemberPlaceholder
      eyebrow="Learn with Nova"
      title="Your lessons happen inside the scene."
      description="Nova, the AI teacher, will guide each lesson by moving the camera, changing time and highlighting objects while it explains."
      items={["Level 1: Stargazer", "Level 2: Explorer", "Level 3: Navigator", "Level 4: Astrophysicist"]}
    />
  );
}
