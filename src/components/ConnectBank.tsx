import { useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import { Landmark } from "lucide-react";
import { toast } from "sonner";
import { createLinkToken, saveConnection, saveLinkToken } from "@/lib/plaid";

export default function ConnectBank() {
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { open, ready } = usePlaidLink({
    token: linkToken,
    onSuccess: async (public_token, metadata) => {
      try {
        await saveConnection(public_token, metadata.institution?.name);
        toast.success("Bank connected");
      } catch {
        toast.error("Connected, but saving failed. Please try again.");
      }
      setLinkToken(null);
      setBusy(false);
    },
    onExit: () => {
      setLinkToken(null);
      setBusy(false);
    },
  });

  useEffect(() => {
    if (linkToken && ready) open();
  }, [linkToken, ready, open]);

  async function start() {
    setBusy(true);
    try {
      const token = await createLinkToken();
      saveLinkToken(token); // Chase redirects away and back, so this token must survive the trip
      setLinkToken(token);
    } catch {
      toast.error("Couldn't start the bank connection. Please try again.");
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={start}
      disabled={busy}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-input bg-card font-semibold text-primary disabled:opacity-60"
    >
      <Landmark className="size-5" /> {busy ? "Opening…" : "Connect Chase account"}
    </button>
  );
}
