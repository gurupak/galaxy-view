"use client";

import Link from "next/link";
import { Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const UNLOCKS = [
  "Nova, the AI teacher that flies the camera while it explains",
  "Full fact sheets, sources, missions and live data",
  "The Milky Way, other galaxies and the observable universe",
  "Light speed journeys to any star or galaxy, with the spacetime diagram",
  "All 4 course levels, quizzes, badges and titles",
  "Progress saved across your devices",
];

export function GateDialog({ open, onOpenChange, feature, next = "/explore" }: { open: boolean; onOpenChange: (o: boolean) => void; feature: string; next?: string }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-primary">Members only</p>
          <DialogTitle>{feature} is for members</DialogTitle>
          <DialogDescription>Signing up is free. Here&apos;s what it unlocks:</DialogDescription>
        </DialogHeader>
        <ul className="space-y-2 text-sm">
          {UNLOCKS.map((u) => (
            <li key={u} className="flex items-start gap-2 text-white/80">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" /> {u}
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <Button asChild className="flex-1">
            <Link href={`/sign-up?next=${encodeURIComponent(next)}`}>
              <Sparkles /> Sign up free
            </Link>
          </Button>
          <Button asChild variant="outline" className="flex-1">
            <Link href={`/sign-in?next=${encodeURIComponent(next)}`}>Sign in</Link>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
