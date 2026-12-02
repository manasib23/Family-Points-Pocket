// One place to read Supabase settings.
// Browser: VITE_* values are baked in at build time by Vite.
// Server (Vercel functions): the same VITE_* variables are also available on process.env,
// so you only set them once in Vercel → Settings → Environment Variables.

export function supabaseUrl(): string | undefined {
  return (
    import.meta.env["VITE_SUPABASE_URL"] ||
    (typeof process !== "undefined" ? process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"] : undefined)
  );
}

export function supabasePublishableKey(): string | undefined {
  return (
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
    (typeof process !== "undefined"
      ? process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]
      : undefined)
  );
}

export function missingEnvMessage(names: string[]): string {
  return `Missing Supabase environment variable(s): ${names.join(", ")}. Add them in Vercel → Settings → Environment Variables (or a local .env file).`;
}

export function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

/** fetch wrapper: new opaque Supabase keys go in the apikey header, not as a Bearer token. */
export function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (isNewSupabaseApiKey(supabaseKey) && headers.get("Authorization") === `Bearer ${supabaseKey}`) {
      headers.delete("Authorization");
    }
    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}
