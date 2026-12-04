import { useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import { createLinkToken, saveConnection, saveLinkToken } from "@/lib/plaid";

export default function ConnectBank() {
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  const { open, ready } = usePlaidLink({
    token: linkToken,
    onSuccess: async (public_token, metadata) => {
      try {
        await saveConnection(public_token, metadata.institution?.name);
        setStatus("Bank connected!");
      } catch {
        setStatus("Connected, but saving failed. Check the function logs.");
      }
      setLinkToken(null);
    },
    onExit: () => setLinkToken(null),
  });

  useEffect(() => {
    if (linkToken && ready) open();
  }, [linkToken, ready, open]);

  const start = async () => {
    setStatus("");
    try {
      const token = await createLinkToken();
      saveLinkToken(token); // Chase redirects away and back, so this token must survive the trip
      setLinkToken(token);
    } catch {
      setStatus("Couldn't start the bank connection. Are you signed in?");
    }
  };

  return (
    <div>
      <button onClick={start}>Connect bank</button>
      {status && <p>{status}</p>}
    </div>
  );
}
