import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonResponse = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Metode HTTP tidak diizinkan." }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return jsonResponse({ error: "Token autentikasi tidak ditemukan." }, 401);
    }
    const jwt = authHeader.replace("Bearer ", "").trim();

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Konfigurasi server belum lengkap." }, 500);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // 1. Verifikasi user pemanggil
    const {
      data: { user: caller },
      error: callerErr,
    } = await supabaseAdmin.auth.getUser(jwt);

    if (callerErr || !caller) {
      return jsonResponse(
        { error: "Sesi tidak valid atau sudah berakhir." },
        401,
      );
    }

    // 2. Pastikan pemanggil adalah admin
    const { data: callerProfile, error: roleErr } = await supabaseAdmin
      .from("profiles")
      .select("role")
      .eq("id", caller.id)
      .maybeSingle();

    if (roleErr) {
      console.error("Gagal membaca profil pemanggil:", roleErr);
      return jsonResponse(
        { error: `Gagal memeriksa role admin: ${roleErr.message}` },
        500,
      );
    }

    const callerRole = String(callerProfile?.role ?? "")
      .trim()
      .toLowerCase();
    if (callerRole !== "admin") {
      console.error("Role bukan admin:", {
        callerId: caller.id,
        callerEmail: caller.email,
        role: callerProfile?.role ?? null,
      });
      return jsonResponse(
        {
          error: `Akses ditolak. Akun login (${caller.email ?? caller.id}) terbaca sebagai role "${callerProfile?.role ?? "kosong"}", bukan "admin".`,
        },
        403,
      );
    }

    // 3. Validasi input
    const body = await req.json();
    const targetUserId =
      typeof body?.targetUserId === "string" ? body.targetUserId.trim() : "";
    const newPassword =
      typeof body?.newPassword === "string" ? body.newPassword : "";

    if (!targetUserId) {
      return jsonResponse({ error: "ID member tidak valid." }, 400);
    }
    if (newPassword.length < 6) {
      return jsonResponse({ error: "Password baru minimal 6 karakter." }, 400);
    }

    if (!/^[A-Z]/.test(newPassword)) {
      return jsonResponse(
        { error: "Password baru harus diawali huruf besar (A–Z)." },
        400,
      );
    }

    // 4. Cegah reset akun admin dari menu member
    const { data: targetProfile, error: targetErr } = await supabaseAdmin
      .from("profiles")
      .select("role")
      .eq("id", targetUserId)
      .maybeSingle();

    if (targetErr) {
      console.error("Gagal membaca profil target:", targetErr);
      return jsonResponse(
        { error: `Gagal memeriksa akun member: ${targetErr.message}` },
        500,
      );
    }
    if (!targetProfile) {
      return jsonResponse({ error: "Akun member tidak ditemukan." }, 404);
    }
    if (
      String(targetProfile.role ?? "")
        .trim()
        .toLowerCase() === "admin"
    ) {
      return jsonResponse(
        { error: "Password akun admin tidak dapat direset dari menu member." },
        403,
      );
    }

    // 5. Update password via Supabase Auth Admin API
    const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(
      targetUserId,
      { password: newPassword },
    );

    if (updateErr) {
      return jsonResponse({ error: updateErr.message }, 400);
    }

    return jsonResponse({ success: true });
  } catch (err) {
    return jsonResponse(
      {
        error:
          err instanceof Error ? err.message : "Terjadi kesalahan pada server.",
      },
      500,
    );
  }
});
