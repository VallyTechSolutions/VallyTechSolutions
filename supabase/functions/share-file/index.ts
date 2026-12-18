import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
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
  if (req.headers.get("Origin") !== ALLOWED_ORIGIN) return Response.json({ error: "Origin not allowed" }, { status: 403, headers: corsHeaders });

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return Response.json({ error: "A signed-in session is required" }, { status: 401, headers: corsHeaders });
  if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY) return Response.json({ error: "Sharing service is not configured" }, { status: 503, headers: corsHeaders });

  try {
    const userClient = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user }, error: authError } = await userClient.auth.getUser(token);
    if (authError || !user || !user.email_confirmed_at) return Response.json({ error: "A confirmed customer session is required" }, { status: 401, headers: corsHeaders });

    const body = await req.json();
    const fileId = String(body?.fileId || "");
    const email = String(body?.email || "").trim().toLowerCase();
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidPattern.test(fileId) || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return Response.json({ error: "Enter a valid file and customer email address" }, { status: 400, headers: corsHeaders });
    }
    if (email === (user.email || "").toLowerCase()) return Response.json({ error: "You cannot share a file with your own account" }, { status: 400, headers: corsHeaders });

    const { data: file, error: fileError } = await admin.from("files").select("id,owner_id").eq("id", fileId).eq("owner_id", user.id).maybeSingle();
    if (fileError || !file) return Response.json({ error: "File not found in your private workspace" }, { status: 404, headers: corsHeaders });

    let recipient = null;
    for (let page = 1; page <= 20 && !recipient; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return Response.json({ error: "Could not verify the recipient account" }, { status: 503, headers: corsHeaders });
      recipient = (data.users || []).find(candidate => (candidate.email || "").toLowerCase() === email && !!candidate.email_confirmed_at) || null;
      if (!data.users || data.users.length < 1000) break;
    }
    if (!recipient) return Response.json({ error: "No confirmed VallyTech Cloud customer account was found for that email" }, { status: 404, headers: corsHeaders });
    if (recipient.id === user.id) return Response.json({ error: "You cannot share a file with your own account" }, { status: 400, headers: corsHeaders });

    const { error: shareError } = await admin.from("file_shares").upsert({
      file_id: file.id,
      owner_id: user.id,
      shared_with_user_id: recipient.id,
      permission: "viewer",
    }, { onConflict: "file_id,shared_with_user_id" });
    if (shareError) return Response.json({ error: "The file share could not be saved" }, { status: 500, headers: corsHeaders });

    return Response.json({ ok: true, permission: "viewer" }, { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch {
    return Response.json({ error: "The sharing request could not be completed safely" }, { status: 400, headers: corsHeaders });
  }
});
