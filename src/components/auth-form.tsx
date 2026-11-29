"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signInAction, signUpAction, type AuthState } from "@/lib/auth/actions";

export function AuthForm({ mode, next }: { mode: "sign-in" | "sign-up"; next?: string }) {
  const signUp = mode === "sign-up";
  const [state, action, pending] = useActionState<AuthState, FormData>(signUp ? signUpAction : signInAction, {});
  const q = next ? `?next=${encodeURIComponent(next)}` : "";

  return (
    <Card className="w-full max-w-sm border-white/10 bg-black/45">
      <CardHeader>
        <CardTitle className="text-xl font-medium">{signUp ? "Create your free account" : "Welcome back"}</CardTitle>
        <CardDescription>{signUp ? "Unlock Nova, every course and saved progress." : "Sign in to pick up where you left off."}</CardDescription>
      </CardHeader>
      <form action={action}>
        <CardContent className="grid gap-4">
          <input type="hidden" name="next" value={next ?? ""} />
          {signUp && (
            <div className="grid gap-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" name="name" autoComplete="name" placeholder="Ada" required />
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="password">Password</Label>
            <Input id="password" name="password" type="password" autoComplete={signUp ? "new-password" : "current-password"} required minLength={signUp ? 8 : undefined} />
          </div>
          {state.error && (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          )}
        </CardContent>
        <CardFooter className="mt-6 flex-col gap-4">
          <Button type="submit" className="w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {signUp ? "Sign up" : "Sign in"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            {signUp ? "Already have an account? " : "New here? "}
            <Link href={(signUp ? "/sign-in" : "/sign-up") + q} className="text-primary underline-offset-4 hover:underline">
              {signUp ? "Sign in" : "Create a free account"}
            </Link>
          </p>
          <p className="text-center text-[11px] text-white/30">Development sign-in: any email works until Better Auth is connected.</p>
        </CardFooter>
      </form>
    </Card>
  );
}
