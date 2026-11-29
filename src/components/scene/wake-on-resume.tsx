"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";

/**
 * R3F stops its loop while every canvas is asleep and doesn't restart it when frameloop flips back
 * to "always": kick it with invalidate() on wake, or the view freezes on its last frame.
 */
export function WakeOnResume({ asleep }: { asleep: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!asleep) invalidate();
  }, [asleep, invalidate]);
  return null;
}
