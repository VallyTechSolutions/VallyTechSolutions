import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://vallytechsolutions-website.onrender.com",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });

  const origin = req.headers.get("Origin");
  if (origin !== "https://vallytechsolutions-website.onrender.com") {
    return Response.json({ error: "Origin not allowed" }, { status: 403, headers: corsHeaders });
  }

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return Response.json({ error: "A signed-in session is required" }, { status: 401, headers: corsHeaders });

  const url = Deno.env.get("SUPABASE_URL");
  const publishableKeys = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
  const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
  const ownerEmail = (Deno.env.get("OWNER_EMAIL") || "").trim().toLowerCase();
  if (!url || !publishableKeys || !secretKeys || !ownerEmail) {
    return Response.json({ error: "Owner bootstrap is not configured on the server" }, { status: 503, headers: corsHeaders });
  }

  try {
    const publicKey = JSON.parse(publishableKeys).default;
    const secretKey = JSON.parse(secretKeys).default;
    if (!publicKey || !secretKey) throw new Error("Required server keys are unavailable");

    const authClient = createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error: userError } = await authClient.auth.getUser(token);
    if (userError || !user) return Response.json({ error: "Session could not be verified" }, { status: 401, headers: corsHeaders });
    if (!user.email_confirmed_at || (user.email || "").toLowerCase() !== ownerEmail) {
      return Response.json({ error: "This verified account is not authorized for owner access" }, { status: 403, headers: corsHeaders });
    }

    const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
    if (user.app_metadata?.role === "owner") {
      return Response.json({ ok: true, role: "owner", unchanged: true }, { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, role: "owner" },
    });
    if (updateError) throw updateError;
    return Response.json({ ok: true, role: "owner" }, { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (_error) {
    return Response.json({ error: "Owner verification failed safely. Check server configuration and logs." }, { status: 500, headers: corsHeaders });
  }
});
