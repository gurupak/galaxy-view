import type { NovaLevel, SceneCommand } from "./types";

export interface NovaHandlers {
  onMeta?: (conversationId: string) => void;
  onDelta?: (text: string) => void;
  onReplace?: (text: string) => void;
  onRetract?: () => void;
  onCommand?: (command: SceneCommand) => void;
  onDone?: (questionsLeft: number) => void;
  onError?: (message: string) => void;
}

/** Sends a question to Nova and calls the handlers as the Server-Sent Events arrive. */
export async function askNova(
  body: { message: string; conversation_id?: string; level: NovaLevel; deep?: boolean },
  h: NovaHandlers,
  signal?: AbortSignal,
) {
  const res = await fetch("/api/nova/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const detail = await res.json().then((j) => j.detail, () => null);
    h.onError?.(typeof detail === "string" ? detail : "Nova couldn't answer just now. Please try again.");
    return;
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let end: number;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const event = /^event: (.+)$/m.exec(block)?.[1];
      const raw = /^data: (.+)$/m.exec(block)?.[1];
      if (!event || !raw) continue;
      const data = JSON.parse(raw);
      if (event === "meta") h.onMeta?.(data.conversation_id);
      else if (event === "delta") h.onDelta?.(data.text);
      else if (event === "replace") h.onReplace?.(data.text);
      else if (event === "retract") h.onRetract?.();
      else if (event === "command") h.onCommand?.(data.command);
      else if (event === "done") h.onDone?.(data.questions_left);
      else if (event === "error") h.onError?.(data.message);
    }
  }
}

export async function novaUsage(): Promise<number | null> {
  const res = await fetch("/api/nova/usage", { cache: "no-store" }).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json()).questions_left;
}
