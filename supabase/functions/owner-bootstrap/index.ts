import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const PROJECT_URL = "https://ygwukwgwejjbfajtkjix.supabase.co";
const PUBLISHABLE_KEY = "sb_publishable_NXYj9NbPgW82iRf1VNfpyQ_7D1k-RKi";
const OWNER_EMAIL = "vallytechsolutions.bizassist26@outlook.com";
const ALLOWED_ORIGIN = "https://vallytechsolutions-website.onrender.com";

const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  if (req.headers.get("Origin") !== ALLOWED_ORIGIN) {
    return Response.json({ error: "Origin not allowed" }, { status: 403, headers: corsHeaders });
  }

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return Response.json({ error: "A signed-in session is required" }, { status: 401, headers: corsHeaders });

  try {
    const client = createClient(PROJECT_URL, PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error } = await client.auth.getUser(token);
    if (error || !user) return Response.json({ error: "Session could not be verified" }, { status: 401, headers: corsHeaders });

    const isVerifiedOwner =
      !!user.email_confirmed_at &&
      (user.email || "").toLowerCase() === OWNER_EMAIL &&
      user.app_metadata?.role === "owner";

    if (!isVerifiedOwner) {
      return Response.json({ error: "This verified account has not been granted owner access" }, { status: 403, headers: corsHeaders });
    }

    return Response.json({ ok: true, role: "owner" }, {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch {
    return Response.json({ error: "Owner verification failed safely" }, { status: 500, headers: corsHeaders });
  }
});
