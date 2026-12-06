import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { usePlaidLink } from "react-plaid-link";
import { getLinkToken, saveConnection } from "@/lib/plaid";

export const Route = createFileRoute("/_authenticated/oauth-return")({
  component: OAuthReturn,
});

function OAuthReturn() {
  const navigate = useNavigate();
  const [token, setToken] = useState<string | null>(null);
  const [redirectUri, setRedirectUri] = useState<string | undefined>();
  const [message, setMessage] = useState("Finishing your bank connection…");

  // localStorage and window only exist in the browser, so read them after mount
  useEffect(() => {
    const saved = getLinkToken();
    if (!saved) setMessage("This connection expired. Please go back and try again.");
    setToken(saved);
    setRedirectUri(window.location.href);
  }, []);

  const { open, ready } = usePlaidLink({
    token,
    ...(redirectUri ? { receivedRedirectUri: redirectUri } : {}),
    onSuccess: async (public_token, metadata) => {
      try {
        await saveConnection(public_token, metadata.institution?.name);
        navigate({ to: "/home" });
      } catch {
        setMessage("Connected, but saving failed. Check the function logs.");
      }
    },
    onExit: () => navigate({ to: "/home" }),
  });

  useEffect(() => {
    if (ready) open();
  }, [ready, open]);

  return <p className="p-5 text-lg">{message}</p>;
}
