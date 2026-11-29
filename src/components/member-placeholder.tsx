import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function MemberPlaceholder({ eyebrow, title, description, items }: { eyebrow: string; title: string; description: string; items: string[] }) {
  return (
    <div className="pt-8">
      <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-primary/90">{eyebrow}</p>
      <h1 className="mt-3 text-3xl font-light tracking-tight text-white sm:text-4xl">{title}</h1>
      <p className="mt-3 max-w-xl text-white/60">{description}</p>
      <Card className="mt-8 border-white/10 bg-white/[0.02]">
        <CardHeader>
          <CardTitle className="text-base font-medium">Coming next</CardTitle>
          <CardDescription>This page is a placeholder behind the sign-in gate.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-2 text-sm text-white/70 sm:grid-cols-2">
            {items.map((i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="size-1.5 rounded-full bg-primary" /> {i}
              </li>
            ))}
          </ul>
          <Button asChild className="mt-6" variant="outline">
            <Link href="/explore">Back to the solar system</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
