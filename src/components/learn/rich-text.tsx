import { Fragment } from "react";

/** Lesson text: paragraphs split on blank lines, **bold** spans. Content comes from our own repo. */
export function RichText({ text, className }: { text: string; className?: string }) {
  const paragraphs = text.trim().split(/\n\s*\n/);
  return (
    <div className={className}>
      {paragraphs.map((p, i) => (
        <p key={i} className="mb-3 last:mb-0">
          {p.split(/(\*\*[^*]+\*\*)/).map((part, j) =>
            part.startsWith("**") && part.endsWith("**") ? (
              <strong key={j} className="font-semibold text-white">{part.slice(2, -2)}</strong>
            ) : (
              <Fragment key={j}>{part.replace(/\n/g, " ")}</Fragment>
            ),
          )}
        </p>
      ))}
    </div>
  );
}
