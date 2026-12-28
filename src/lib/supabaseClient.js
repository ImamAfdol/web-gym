import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "VITE_SUPABASE_URL atau VITE_SUPABASE_ANON_KEY belum dikonfigurasi.",
  );
}

const supabaseOrigin = new URL(supabaseUrl).origin;

const SESSION_EXPIRED_MESSAGE =
  "Sesi Anda telah berakhir, silakan masuk kembali.";

let sessionExpiredHandler = null;
let sessionExpirationPromise = null;
let refreshSessionPromise = null;
let refreshSessionToken = null;

export const setSessionExpiredHandler = (handler) => {
  sessionExpiredHandler = handler;
};

const getJwtSubject = (token) => {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const payload = JSON.parse(atob(padded));
    return typeof payload?.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
};

const isPostgrestRequest = (input) => {
  try {
    const requestUrl = input instanceof Request ? input.url : String(input);
    const request = new URL(requestUrl, supabaseUrl);
    return (
      request.origin === supabaseOrigin &&
      request.pathname.startsWith("/rest/v1/")
    );
  } catch {
    return false;
  }
};

const extractBearerToken = (input, init) => {
  try {
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    const auth =
      headers.get("Authorization") || headers.get("authorization") || "";
    const match = auth.match(/^Bearer\s+(.+)$/i);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
};

const isExpiredSessionResponse = (response, body) => {
  // 42501 = permission denied (masalah GRANT/RLS), bukan sesi berakhir
  if (body?.code === "42501") return false;

  return (
    response.status === 401 ||
    body?.code === "PGRST301" ||
    /JWT expired/i.test(`${body?.message || ""} ${body?.details || ""}`)
  );
};

const isTransientAuthError = (error) => {
  if (!error) return false;
  if (error.name === "AuthRetryableFetchError") return true;
  const status =
    error.status !== undefined && error.status !== null && error.status !== ""
      ? Number(error.status)
      : NaN;
  if (status >= 500 || status === 429 || status === 0) return true;
  return /failed to fetch|network|fetch failed|timeout|timed out/i.test(
    error.message || "",
  );
};

const parseJsonSafe = async (response) => {
  try {
    return await response.clone().json();
  } catch {
    return null;
  }
};

const buildSessionExpiredResponse = (response) => {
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

const handleSessionExpired = async (failedToken) => {
  if (failedToken) {
    try {
      const { data } = await supabase.auth.getSession();
      const currentToken = data?.session?.access_token || null;
      if (currentToken && currentToken !== failedToken) {
        return false;
      }
    } catch {
      // Lanjut proses logout jika getSession() gagal dibaca
    }
  }

  if (!sessionExpirationPromise) {
    sessionExpirationPromise = Promise.resolve()
      .then(() =>
        sessionExpiredHandler
          ? sessionExpiredHandler()
          : supabase.auth.signOut(),
      )
      .catch((err) => {
        console.error("Gagal menangani sesi berakhir:", err);
      })
      .finally(() => {
        sessionExpirationPromise = null;
      });
  }
  await sessionExpirationPromise;
  return true;
};

const tryRefreshAccessToken = async (failedToken) => {
  if (refreshSessionPromise) {
    const inFlightToken = refreshSessionToken;
    const result = await refreshSessionPromise;
    if (
      inFlightToken === failedToken ||
      result.shouldLogout ||
      result.accessToken !== failedToken
    ) {
      return result;
    }
  }

  if (!refreshSessionPromise) {
    refreshSessionToken = failedToken;
    refreshSessionPromise = (async () => {
      try {
        // 1. Cek apakah token sudah sempat diperbarui di background
        const { data: sessionData, error: sessionError } =
          await supabase.auth.getSession();

        if (sessionError) {
          if (isTransientAuthError(sessionError)) {
            return { accessToken: null, shouldLogout: false };
          }
        } else if (
          sessionData?.session?.access_token &&
          sessionData.session.access_token !== failedToken
        ) {
          return {
            accessToken: sessionData.session.access_token,
            shouldLogout: false,
          };
        } else if (!sessionData?.session) {
          return { accessToken: null, shouldLogout: true };
        }

        // 2. Jika masih token lama, jalankan refresh token secara eksplisit
        const { data: refreshData, error: refreshError } =
          await supabase.auth.refreshSession();

        if (refreshData?.session?.access_token) {
          return {
            accessToken: refreshData.session.access_token,
            shouldLogout: false,
          };
        }

        if (refreshError && isTransientAuthError(refreshError)) {
          return { accessToken: null, shouldLogout: false };
        }

        return { accessToken: null, shouldLogout: true };
      } catch (err) {
        if (isTransientAuthError(err)) {
          return { accessToken: null, shouldLogout: false };
        }
        return { accessToken: null, shouldLogout: true };
      } finally {
        refreshSessionPromise = null;
        refreshSessionToken = null;
      }
    })();
  }

  return await refreshSessionPromise;
};

const supabaseFetch = async (input, init) => {
  const isRest = isPostgrestRequest(input);
  const retryRequestSnapshot =
    isRest && input instanceof Request ? input.clone() : null;

  const response = await fetch(input, init);
  if (!isRest || response.ok) return response;

  const body = await parseJsonSafe(response);
  if (!isExpiredSessionResponse(response, body)) return response;

  // Jangan logout otomatis jika request dikirim tanpa token user (mis. anon key)
  const requestToken = extractBearerToken(input, init);
  if (!requestToken || requestToken === supabaseAnonKey) {
    return response;
  }

  // Coba perbarui access token dulu sebelum memaksa logout
  const { accessToken, shouldLogout } =
    await tryRefreshAccessToken(requestToken);

  if (accessToken && accessToken !== requestToken) {
    // Jangan replay request milik akun lama memakai token akun baru setelah ganti akun
    const oldSub = getJwtSubject(requestToken);
    const newSub = getJwtSubject(accessToken);
    if (oldSub && newSub && oldSub !== newSub) {
      return response;
    }
    const retryHeaders = new Headers(
      init?.headers ?? retryRequestSnapshot?.headers,
    );
    retryHeaders.set("Authorization", `Bearer ${accessToken}`);

    const retryResponse = await fetch(retryRequestSnapshot ?? input, {
      ...init,
      headers: retryHeaders,
    });

    if (retryResponse.ok) return retryResponse;

    const retryBody = await parseJsonSafe(retryResponse);
    if (!isExpiredSessionResponse(retryResponse, retryBody)) {
      return retryResponse;
    }

    const didExpire = await handleSessionExpired(accessToken);
    return didExpire
      ? buildSessionExpiredResponse(retryResponse)
      : retryResponse;
  }

  // Jika gagal karena jaringan/server sementara, jangan keluarkan user
  if (!shouldLogout) {
    return response;
  }

  const didExpire = await handleSessionExpired(requestToken);
  return didExpire ? buildSessionExpiredResponse(response) : response;
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
  global: { fetch: supabaseFetch },
});
