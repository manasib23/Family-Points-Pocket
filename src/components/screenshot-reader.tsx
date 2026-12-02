import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ImageUp } from "lucide-react";
import { readChaseScreenshot, type ScreenshotRead } from "@/lib/screenshot.functions";

type Kind = "points" | "renewal" | "spend";
export type ScreenshotResult = ScreenshotRead;

/** Shrink to at most 2000px on the long side and re-encode as JPEG so uploads stay small. */
async function toJpegBase64(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85).split(",")[1] ?? "";
  } finally { URL.revokeObjectURL(url); }
}

/** Upload or paste a Chase screenshot; the AI fills in the fields below it, which stay editable. */
export function ScreenshotReader({ kind, onRead, disabled = false }: { kind: Kind; onRead: (r: ScreenshotResult) => void; disabled?: boolean }) {
  const read = useServerFn(readChaseScreenshot);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;

  async function handle(file: Blob | null | undefined) {
    if (!file || busy || disabled) return;
    if (!file.type.startsWith("image/")) return void toast.error("Please use a screenshot image.");
    setBusy(true);
    try {
      const data = await toJpegBase64(file);
      const r = await read({ data: { kind, mediaType: "image/jpeg", data } });
      if (r.kind === "failed") return void toast.error(r.error);
      onReadRef.current(r);
    } catch { toast.error("Couldn't read that screenshot. Please type it in instead."); }
    finally { setBusy(false); if (input.current) input.current.value = ""; }
  }

  // Paste (Cmd/Ctrl+V) anywhere on this step.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"));
      if (!item) return;
      e.preventDefault();
      void handle(item.getAsFile());
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  return (
    <div className="rounded-2xl border-2 border-dashed border-input p-4 text-center">
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => handle(e.target.files?.[0])} />
      <button type="button" disabled={busy || disabled} onClick={() => input.current?.click()} className="inline-flex min-h-12 items-center gap-2 text-lg font-bold text-primary disabled:opacity-60">
        <ImageUp className="size-6" /> {busy ? "Reading your screenshot…" : "Upload a screenshot"}
      </button>
      <p className="text-base text-muted-foreground">or paste one here. We'll fill in the boxes for you, or you can type them yourself.</p>
    </div>
  );
}
