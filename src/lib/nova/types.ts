export type NovaLevel = "stargazer" | "explorer" | "navigator" | "astrophysicist";

export const LEVELS: { id: NovaLevel; label: string; hint: string }[] = [
  { id: "stargazer", label: "Stargazer", hint: "New to space" },
  { id: "explorer", label: "Explorer", hint: "Know the planets" },
  { id: "navigator", label: "Navigator", hint: "Orbits and light-years" },
  { id: "astrophysicist", label: "Astrophysicist", hint: "Bring the physics" },
];

export type SceneCommand =
  | { type: "fly_to"; target: string; parent?: string }
  | { type: "set_time"; speed: string }
  | { type: "reset_view" };

export interface NovaMessage {
  role: "user" | "assistant";
  content: string;
  commands?: SceneCommand[];
  error?: boolean;
}
