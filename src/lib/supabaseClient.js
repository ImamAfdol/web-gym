import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

const SESSION_EXPIRED_MESSAGE =
  "Sesi Anda telah berakhir, silakan masuk kembali.";

let sessionExpiredHandler = null;
let sessionExpirationPromise = null;

export const setSessionExpiredHandler = (handler) => {
  sessionExpiredHandler = handler;
};

const isPostgrestRequest = (input) => {
  try {
    const requestUrl = input instanceof Request ? input.url : String(input);
    const request = new URL(requestUrl, supabaseUrl);
    return (
      request.origin === new URL(supabaseUrl).origin &&
      request.pathname.startsWith("/rest/v1/")
    );
  } catch {
    return false;
  }
};

const isExpiredSessionResponse = (response, body) =>
  response.status === 401 ||
  body?.code === "PGRST301" ||
  /JWT expired/i.test(`${body?.message || ""} ${body?.details || ""}`);

const handleSessionExpired = async () => {
  if (!sessionExpirationPromise) {
    sessionExpirationPromise = Promise.resolve()
      .then(() =>
        sessionExpiredHandler
          ? sessionExpiredHandler()
          : supabase.auth.signOut(),
      )
      .finally(() => {
        sessionExpirationPromise = null;
      });
  }
  await sessionExpirationPromise;
};

const supabaseFetch = async (input, init) => {
  const response = await fetch(input, init);
  if (!isPostgrestRequest(input) || response.ok) return response;

  let body = null;
  try {
    body = await response.clone().json();
  } catch {
    // Non-JSON error responses are handled by HTTP status where applicable.
  }

  if (!isExpiredSessionResponse(response, body)) return response;

  await handleSessionExpired();

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.set("content-type", "application/json");

  return new Response(
    JSON.stringify({
      code: "SESSION_EXPIRED",
      message: SESSION_EXPIRED_MESSAGE,
      details: null,
      hint: null,
    }),
    {
      status: response.status,
      statusText: response.statusText,
      headers,
    },
  );
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: supabaseFetch },
});
