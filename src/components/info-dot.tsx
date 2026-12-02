import { useState } from "react";
import { HelpCircle } from "lucide-react";

/** A small question mark that explains itself on hover, focus or tap. */
export function InfoDot({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="group relative inline-flex">
      <button type="button" aria-label={text} onClick={() => setOpen((o) => !o)} onBlur={() => setOpen(false)}
        className="flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
        <HelpCircle className="size-5" />
      </button>
      <span role="tooltip" className={`pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 w-64 -translate-x-1/2 rounded-lg bg-foreground px-3 py-2 text-sm leading-snug text-white shadow-lg ${open ? "block" : "hidden group-hover:block group-focus-within:block"}`}>
        {text}
      </span>
    </span>
  );
}
