"use strict";

const express = require("express");
const crypto = require("node:crypto");
const { AsyncLocalStorage } = require("node:async_hooks");
const { createPinnedEgressProxy, resolvePinned } = require("./security/egress-proxy");
const { createIdentityIssuer } = require("./security/identity-issuer");
const { Pool } = require("pg");
const { chromium } = require("playwright");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "2mb" }));

const PORT = Number(process.env.PORT || 8080);
const TOKEN = String(process.env.JV_FISH_SERVICE_TOKEN || "");
const IDENTITY_SECRET = String(process.env.JV_FISH_IDENTITY_SECRET || "");
const DATABASE_URL = String(process.env.DATABASE_URL || "");
const ENCRYPTION_KEY = Buffer.from(String(process.env.JV_FISH_ENCRYPTION_KEY || ""), "base64");
const pool = DATABASE_URL ? new Pool({ connectionString: DATABASE_URL, ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: true }, options: "-c role=jv_fish_runtime", max: 5 }) : null;
const dbScope = new AsyncLocalStorage();
if (pool) {
  const unscopedQuery = pool.query.bind(pool);
  pool.query = async (...args) => {
    const identity = dbScope.getStore();
    if (!identity) return unscopedQuery(...args);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.workspace_id',$1,true), set_config('app.user_id',$2,true)", [identity.workspaceId, identity.userId]);
      const result = await client.query(...args);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  };
}
const identityIssuer = process.env.JV_FISH_OIDC_ISSUER &&
  process.env.JV_FISH_OIDC_JWKS_URL && IDENTITY_SECRET.length >= 32
  ? createIdentityIssuer({
      issuer: process.env.JV_FISH_OIDC_ISSUER,
      audience: process.env.JV_FISH_OIDC_AUDIENCE || undefined,
      jwksUrl: process.env.JV_FISH_OIDC_JWKS_URL,
      signingSecret: IDENTITY_SECRET,
      resolveMembership: async (userId, workspaceId) => {
        const membership = await dbScope.run({ userId, workspaceId }, () => pool.query(
          "SELECT 1 FROM jv_fish_workspace_members WHERE workspace_id=$1 AND user_id=$2 LIMIT 1",
          [workspaceId, userId]
        ));
        return membership.rowCount > 0;
      }
    }) : null;
const MAX_ACTIONS = 12;
const MAX_TEXT = 20000;
const hostSafetyCache = new Map();

function safeToken(value) {
  if (!TOKEN || !value) return false;
  const a = Buffer.from(TOKEN), b = Buffer.from(value);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function requireServiceToken(req, res, next) {
  const header = String(req.headers.authorization || "");
  const bearer = header.startsWith("Bearer ") ? header.slice(7) : "";
  const supplied = bearer || String(req.headers["x-jv-fish-token"] || "");
  if (!safeToken(supplied)) return res.status(401).json({ success: false, error: "Unauthorised JV Fish service request." });
  if (!pool) return res.status(503).json({ success: false, error: "JV Fish database is not configured." });
  if (ENCRYPTION_KEY.length !== 32) return res.status(503).json({ success: false, error: "JV Fish profile encryption is not configured." });
  return next();
}

async function requireWorkspaceIdentity(req, res, next) {
  const secret = IDENTITY_SECRET;
  const encoded = String(req.headers["x-jv-fish-identity"] || "");
  const signature = String(req.headers["x-jv-fish-signature"] || "");
  if (!secret || !encoded || !signature) return res.status(401).json({ success: false, error: "A signed JV Fish user identity is required." });
  const expected = crypto.createHmac("sha256", secret).update(encoded).digest();
  const supplied = Buffer.from(signature, "hex");
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(expected, supplied)) return res.status(401).json({ success: false, error: "The JV Fish user identity signature is invalid." });
  let identity;
  try { identity = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")); } catch {}
  const now = Math.floor(Date.now() / 1000);
  if (!identity || typeof identity.userId !== "string" || !identity.userId || typeof identity.workspaceId !== "string" || !identity.workspaceId || !Number.isInteger(identity.issuedAt) || Math.abs(now - identity.issuedAt) > 300 || typeof identity.nonce !== "string" || identity.nonce.length < 16) return res.status(401).json({ success: false, error: "The JV Fish user identity is invalid or expired." });
  try {
    const nonceHash = crypto.createHash("sha256").update(identity.nonce).digest("hex");
    const nonce = await pool.query(
      "INSERT INTO jv_fish_identity_nonces(nonce_hash,expires_at) VALUES($1,to_timestamp($2 + 300)) ON CONFLICT DO NOTHING RETURNING nonce_hash",
      [nonceHash, identity.issuedAt]
    );
    if (!nonce.rowCount) return res.status(401).json({ success: false, error: "The JV Fish identity assertion has already been used." });
    await pool.query("DELETE FROM jv_fish_identity_nonces WHERE expires_at < NOW() - INTERVAL '1 hour'");
    const scope = { userId: identity.userId, workspaceId: identity.workspaceId };
    const member = await dbScope.run(scope, () => pool.query(
      "SELECT role FROM jv_fish_workspace_members WHERE workspace_id=$1 AND user_id=$2 LIMIT 1",
      [identity.workspaceId, identity.userId]
    ));
    if (!member.rowCount) return res.status(403).json({ success: false, error: "The user is not a member of this JV Fish workspace." });
    req.identity = { ...scope, role: member.rows[0].role };
    return dbScope.run(req.identity, () => next());
  } catch { return res.status(503).json({ success: false, error: "JV Fish could not verify workspace membership." }); }
}
function requireRole(...allowed) {
  return (req, res, next) => allowed.includes(req.identity?.role) ? next() : res.status(403).json({ success: false, error: "Your JV Fish workspace role cannot perform this action." });
}


function canonicalAction(action) {
  if (!action || !["click", "fill", "press", "select"].includes(action.type)) throw new Error("Only a supported interactive action can be approved.");
  const payload = { type: action.type, selector: String(action.selector || "") };
  if (!payload.selector || payload.selector.length > 1000) throw new Error("An exact page selector is required for approval.");
  if (action.type === "fill" || action.type === "select") payload.value = String(action.value ?? "");
  if (action.type === "press") payload.key = String(action.key || "Enter");
  return payload;
}
function actionPayloadHash(action) {
  return crypto.createHash("sha256").update(JSON.stringify(canonicalAction(action))).digest("hex");
}

function encryptState(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", ENCRYPTION_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}
function decryptState(value) {
  const bytes = Buffer.from(value);
  if (bytes.length < 29) throw new Error("Stored browser profile is invalid.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", ENCRYPTION_KEY, bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"));
}
async function validatePublicUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error("A valid public URL is required."); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      (url.port && !["80", "443"].includes(url.port))) {
    throw new Error("Only credential-free public HTTP(S) URLs on ports 80 and 443 are allowed.");
  }
  await resolvePinned(url.hostname);
  return url.toString();
}
async function recordEvent(client, workspaceId, taskId, actor, type, details = {}) {
  await client.query(
    "INSERT INTO jv_fish_browser_events(workspace_id,task_id,actor_user_id,event_type,details) VALUES($1,$2,$3,$4,$5::jsonb)",
    [workspaceId, taskId, actor, type, JSON.stringify(details)]
  );
}

app.post("/v1/identity/assert", async (req, res) => {
  if (!identityIssuer) return res.status(503).json({ success: false, error: "The VallyTechSolutions OIDC identity provider is not configured." });
  return identityIssuer(req, res);
});

app.get("/", (_req, res) => res.sendFile(__dirname + "/public.html"));
app.get("/lead-hunter", (_req,res)=>res.sendFile(__dirname+"/lead-hunter.html"));
app.get("/admin", (_req, res) => res.sendFile(__dirname + "/dashboard.html"));
app.get("/health/live", (_req, res) => {
  return res.status(200).json({ service: "JV Fish", status: "alive" });
});

app.get("/health", async (_req, res) => {
  let database = false;
  let databaseErrorCode = null;
  try {
    if (pool) {
      await pool.query("SELECT 1");
      database = true;
    }
  } catch (error) {
    databaseErrorCode = typeof error.code === "string" ? error.code : "connection_error";
  }
  const checks = {
    databaseConfigured: Boolean(pool),
    database,
    serviceToken: Boolean(TOKEN),
    identitySecret: IDENTITY_SECRET.length >= 32,
    encryptionKey: ENCRYPTION_KEY.length === 32,
    identityIssuer: Boolean(identityIssuer)
  };
  const ready = Object.values(checks).every(Boolean);
  if (!ready) console.warn("JV Fish readiness check failed", { checks, databaseErrorCode });
  res.status(ready ? 200 : 503).json({
    service: "JV Fish",
    status: ready ? "ready" : "configuration_required",
    browserEngine: "Playwright Chromium",
    checks,
    ...(databaseErrorCode ? { databaseErrorCode } : {})
  });
});

app.post("/v1/profiles", requireServiceToken, requireWorkspaceIdentity, requireRole("owner", "admin", "operator"), async (req, res) => {
  const { name, description, storageState } = req.body || {};
  const workspaceId = req.identity.workspaceId;
  const createdBy = req.identity.userId;
  if (!workspaceId || !name || !createdBy || !storageState || !Array.isArray(storageState.cookies) || !Array.isArray(storageState.origins)) {
    return res.status(400).json({ success: false, error: "name and a valid browser storageState are required." });
  }
  try {
    const result = await pool.query(
      "INSERT INTO jv_fish_browser_profiles(workspace_id,name,description,storage_state_ciphertext,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id,name,status,created_at",
      [workspaceId, name, description || null, encryptState(storageState), createdBy]
    );
    return res.status(201).json({ success: true, profile: result.rows[0] });
  } catch (error) {
    return res.status(400).json({ success: false, error: error.code === "23505" ? "A profile with that name already exists in this workspace." : "The browser profile could not be saved." });
  }
});

app.get("/v1/profiles", requireServiceToken, requireWorkspaceIdentity, async (req, res) => {
  const workspaceId = req.identity.workspaceId;
  if (!workspaceId) return res.status(400).json({ success: false, error: "workspaceId is required." });
  const result = await pool.query(
    "SELECT id,name,description,status,created_by,created_at,updated_at FROM jv_fish_browser_profiles WHERE workspace_id=$1 ORDER BY created_at DESC",
    [workspaceId]
  );
  return res.json({ success: true, profiles: result.rows });
});


app.post("/v1/tasks", requireServiceToken, requireWorkspaceIdentity, requireRole("owner", "admin", "operator"), async (req, res) => {
  const body = req.body || {};
  const workspaceId = req.identity.workspaceId;
  const actor = req.identity.userId;
  const instructions = typeof body.instructions === "string" ? body.instructions.trim().slice(0, 4000) : "";
  let targetUrl;
  try { targetUrl = await validatePublicUrl(String(body.targetUrl || "")); }
  catch (error) { return res.status(400).json({ success: false, error: error.message }); }
  if (!workspaceId || !actor || !instructions) return res.status(400).json({ success: false, error: "workspaceId, requestedBy and instructions are required." });
  try {
    const result = await pool.query(
      "INSERT INTO jv_fish_browser_tasks(workspace_id,requested_by,profile_id,task_type,target_url,instructions,status) VALUES($1,$2,$3,$4,$5,$6,'queued') RETURNING id,status,created_at",
      [workspaceId, actor, body.profileId || null, ["navigate","research","form_fill","download","screenshot","custom"].includes(body.taskType) ? body.taskType : "custom", targetUrl, instructions]
    );
    return res.status(201).json({ success: true, task: result.rows[0] });
  } catch {
    return res.status(400).json({ success: false, error: "The JV Fish task could not be created." });
  }
});

app.post("/v1/tasks/:taskId/approvals", requireServiceToken, requireWorkspaceIdentity, requireRole("owner"), async (req, res) => {
  const body = req.body || {};
  const workspaceId = req.identity.workspaceId;
  const decidedBy = req.identity.userId;
  const actionSummary = typeof body.actionSummary === "string" ? body.actionSummary.trim().slice(0, 1000) : "";
  let payloadHash;
  try { payloadHash = actionPayloadHash(body.approvedAction); } catch (error) { return res.status(400).json({ success: false, error: error.message }); }
  if (!actionSummary) {
    return res.status(400).json({ success: false, error: "A workspace, approver, exact action summary and explicit owner approval are required." });
  }
  try {
    const task = await pool.query("SELECT requested_by FROM jv_fish_browser_tasks WHERE id=$1 AND workspace_id=$2 AND status='queued'", [req.params.taskId, workspaceId]);
    if (!task.rowCount) return res.status(404).json({ success: false, error: "Queued task not found in this workspace." });
    const approval = await pool.query(
      "INSERT INTO jv_fish_approvals(workspace_id,task_id,requested_by,action_summary,action_payload_hash,decision,decided_by,decided_at) VALUES($1,$2,$3,$4,$5,'approved',$6,NOW()) RETURNING id,action_summary,decision,decided_at",
      [workspaceId, req.params.taskId, task.rows[0].requested_by, actionSummary, payloadHash, decidedBy]
    );
    return res.status(201).json({ success: true, approval: approval.rows[0] });
  } catch {
    return res.status(400).json({ success: false, error: "The JV Fish approval could not be recorded." });
  }
});

app.post("/v1/browser/run", requireServiceToken, requireWorkspaceIdentity, requireRole("owner", "admin", "operator"), async (req, res) => {
  const body = req.body || {};
  const workspaceId = req.identity.workspaceId;
  const actor = req.identity.userId;
  const instructions = typeof body.instructions === "string" ? body.instructions.trim().slice(0, 4000) : "";
  const targetUrl = typeof body.targetUrl === "string" ? body.targetUrl : "";
  const actions = Array.isArray(body.actions) ? body.actions : [];
  if (!workspaceId || !actor || !instructions || !targetUrl || actions.length > MAX_ACTIONS) {
    return res.status(400).json({ success: false, error: "workspaceId, requestedBy, instructions, targetUrl and no more than 12 actions are required." });
  }
  let safeTarget;
  try { safeTarget = await validatePublicUrl(targetUrl); }
  catch (error) { return res.status(400).json({ success: false, error: error.message }); }

  const client = await pool.connect();
  let taskId;
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.workspace_id',$1,true), set_config('app.user_id',$2,true)", [workspaceId, actor]);
    if (body.taskId) {
      const existing = await client.query(
        "SELECT id,target_url,instructions FROM jv_fish_browser_tasks WHERE id=$1 AND workspace_id=$2 AND requested_by=$3 AND status='queued' FOR UPDATE",
        [body.taskId, workspaceId, actor]
      );
      if (!existing.rowCount || existing.rows[0].target_url !== safeTarget || existing.rows[0].instructions !== instructions) {
        throw new Error("Queued task does not match this workspace, requester, URL and instructions.");
      }
      taskId = existing.rows[0].id;
      await client.query("UPDATE jv_fish_browser_tasks SET status='running',started_at=NOW(),profile_id=COALESCE($2,profile_id) WHERE id=$1", [taskId, body.profileId || null]);
    } else {
      if (actions.some(action => action && ["click","fill","press","select"].includes(action.type))) throw new Error("Create a task and record explicit approval before running interactive page actions.");
      const task = await client.query(
        "INSERT INTO jv_fish_browser_tasks(workspace_id,requested_by,profile_id,task_type,target_url,instructions,status,started_at) VALUES($1,$2,$3,'custom',$4,$5,'running',NOW()) RETURNING id",
        [workspaceId, actor, body.profileId || null, safeTarget, instructions]
      );
      taskId = task.rows[0].id;
    }
    await recordEvent(client, workspaceId, taskId, actor, "task_started", { targetUrl: safeTarget });
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    client.release();
    return res.status(400).json({ success: false, error: "The browser task could not be recorded." });
  }

  let browser;
  const egressProxy = createPinnedEgressProxy();
  let proxyUrl;
  try {
    proxyUrl = await egressProxy.listen();
    let storageState;
    if (body.profileId) {
      const profile = await pool.query(
        "SELECT storage_state_ciphertext FROM jv_fish_browser_profiles WHERE id=$1 AND workspace_id=$2 AND status='active'",
        [body.profileId, workspaceId]
      );
      if (!profile.rowCount) throw new Error("The requested browser profile was not found in this workspace.");
      if (profile.rows[0].storage_state_ciphertext) storageState = decryptState(profile.rows[0].storage_state_ciphertext);
    }
    browser = await chromium.launch({ headless: true, proxy: { server: proxyUrl, bypass: "" }, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-quic", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"] });
    const context = await browser.newContext({ ...(storageState ? { storageState } : {}), acceptDownloads: true });
    await context.route("**/*", async route => {
      try { await validatePublicUrl(route.request().url()); await route.continue(); }
      catch { await route.abort("blockedbyclient"); }
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(safeTarget, { waitUntil: "domcontentloaded", timeout: 45000 });
    const outputs = [];
    for (const action of actions) {
      if (!action || typeof action.type !== "string") throw new Error("Each browser action must have a type.");
      if (["click", "fill", "press", "select"].includes(action.type)) {
        if (!action.approvalId) throw new Error("Interactive page actions require a separately approved action record.");
        const approval = await pool.query(
          "SELECT id,action_summary,action_payload_hash FROM jv_fish_approvals WHERE id=$1 AND task_id=$2 AND workspace_id=$3 AND decision='approved'",
          [action.approvalId, taskId, workspaceId]
        );
        if (!approval.rowCount || String(action.approvalSummary || "") !== approval.rows[0].action_summary || actionPayloadHash(action) !== approval.rows[0].action_payload_hash) {
          throw new Error("The interactive action has no matching approved JV Fish approval for this exact action.");
        }
      }
      if (action.type === "click") await page.locator(String(action.selector || "")).click();
      else if (action.type === "fill") await page.locator(String(action.selector || "")).fill(String(action.value || ""));
      else if (action.type === "press") await page.locator(String(action.selector || "")).press(String(action.key || "Enter"));
      else if (action.type === "select") await page.locator(String(action.selector || "")).selectOption(String(action.value || ""));
      else if (action.type === "scroll") await page.evaluate(y => window.scrollBy(0, y), Math.max(-2000, Math.min(2000, Number(action.pixels || 500))));
      else if (action.type === "wait") await page.waitForTimeout(Math.max(100, Math.min(5000, Number(action.milliseconds || 500))));
      else if (action.type === "extract_text") outputs.push({ type: action.type, text: (await page.locator("body").innerText()).slice(0, MAX_TEXT) });
      else if (action.type === "extract_links") outputs.push({ type: action.type, links: await page.locator("a[href]").evaluateAll(nodes => nodes.slice(0, 200).map(a => ({ text: (a.innerText || "").trim().slice(0, 300), href: a.href }))) });
      else if (action.type === "screenshot") outputs.push({ type: action.type, screenshotBase64: (await page.screenshot({ fullPage: false, type: "jpeg", quality: 65 })).toString("base64") });
      else throw new Error("Unsupported JV Fish browser action: " + action.type);
    }
    if (!actions.some(action => action && action.type === "extract_text")) {
      outputs.push({ type: "extract_text", text: (await page.locator("body").innerText()).slice(0, MAX_TEXT) });
    }
    if (body.profileId) {
      const updatedState = await context.storageState();
      await pool.query(
        "UPDATE jv_fish_browser_profiles SET storage_state_ciphertext=$1,updated_at=NOW() WHERE id=$2 AND workspace_id=$3",
        [encryptState(updatedState), body.profileId, workspaceId]
      );
    }
    const result = { finalUrl: page.url(), title: await page.title(), outputs };
    await pool.query("UPDATE jv_fish_browser_tasks SET status='completed',result=$2::jsonb,finished_at=NOW() WHERE id=$1", [taskId, JSON.stringify(result)]);
    await pool.query(
      "INSERT INTO jv_fish_browser_events(workspace_id,task_id,actor_user_id,event_type,details) VALUES($1,$2,$3,'task_completed',$4::jsonb)",
      [workspaceId, taskId, actor, JSON.stringify({ finalUrl: result.finalUrl, title: result.title })]
    );
    await context.close();
    await browser.close();
    await egressProxy.close();
    client.release();
    return res.json({ success: true, taskId, result });
  } catch (error) {
    if (browser) await browser.close().catch(() => {});
    await egressProxy.close().catch(() => {});
    await pool.query("UPDATE jv_fish_browser_tasks SET status='failed',error=$2,finished_at=NOW() WHERE id=$1", [taskId, String(error.message || "Browser task failed").slice(0, 500)]).catch(() => {});
    await pool.query(
      "INSERT INTO jv_fish_browser_events(workspace_id,task_id,actor_user_id,event_type,details) VALUES($1,$2,$3,'task_failed',$4::jsonb)",
      [workspaceId, taskId, actor, JSON.stringify({ reason: String(error.message || "Browser task failed").slice(0, 300) })]
    ).catch(() => {});
    client.release();
    return res.status(502).json({ success: false, taskId, error: String(error.message || "Browser task failed").slice(0, 300) });
  }
});

app.get("/v1/tasks/:taskId", requireServiceToken, requireWorkspaceIdentity, async (req, res) => {
  const workspaceId = req.identity.workspaceId;
  const result = await pool.query(
    "SELECT id,status,target_url,result,error,created_at,started_at,finished_at FROM jv_fish_browser_tasks WHERE id=$1 AND workspace_id=$2",
    [req.params.taskId, workspaceId]
  );
  if (!result.rowCount) return res.status(404).json({ success: false, error: "Task not found in this workspace." });
  return res.json({ success: true, task: result.rows[0] });
});


app.get("/v1/memory", requireServiceToken, requireWorkspaceIdentity, async (req, res) => {
  const workspaceId = req.identity.workspaceId;
  const ownerUserId = req.identity.userId;
  if (!workspaceId || !ownerUserId) return res.status(400).json({ success: false, error: "workspaceId and ownerUserId are required." });
  const result = await pool.query(
    "SELECT id,category,memory_key,content,source_task_id,created_at,updated_at FROM jv_fish_memory_records WHERE workspace_id=$1 AND owner_user_id=$2 ORDER BY updated_at DESC LIMIT 200",
    [workspaceId, ownerUserId]
  );
  return res.json({ success: true, memories: result.rows });
});

app.post("/v1/memory", requireServiceToken, requireWorkspaceIdentity, requireRole("owner", "admin", "operator"), async (req, res) => {
  const body = req.body || {};
  const workspaceId = req.identity.workspaceId;
  const ownerUserId = req.identity.userId;
  const category = String(body.category || "");
  const memoryKey = String(body.memoryKey || "").trim().slice(0, 200);
  if (!["project","decision","task","preference","company"].includes(category) || !memoryKey || body.content == null) {
    return res.status(400).json({ success: false, error: "workspaceId, ownerUserId, valid category, memoryKey and content are required." });
  }
  const result = await pool.query(
    "INSERT INTO jv_fish_memory_records(workspace_id,owner_user_id,category,memory_key,content,source_task_id) VALUES($1,$2,$3,$4,$5::jsonb,$6) ON CONFLICT(workspace_id,owner_user_id,category,memory_key) DO UPDATE SET content=EXCLUDED.content,source_task_id=EXCLUDED.source_task_id,updated_at=NOW() RETURNING id,category,memory_key,content,updated_at",
    [workspaceId, ownerUserId, category, memoryKey, JSON.stringify(body.content), body.sourceTaskId || null]
  );
  return res.json({ success: true, memory: result.rows[0] });
});


app.post("/dashboard/sign", (req, res) => {
  const { token, userId, workspaceId } = req.body || {};
  if (!safeToken(String(token || ""))) return res.status(401).json({ success:false, error:"Invalid service token." });
  if (!userId || !workspaceId) return res.status(400).json({ success:false, error:"userId and workspaceId required." });
  const identity = Buffer.from(JSON.stringify({ userId:String(userId), workspaceId:String(workspaceId), issuedAt:Math.floor(Date.now()/1000), nonce:crypto.randomBytes(24).toString("hex") })).toString("base64url");
  const signature = crypto.createHmac("sha256", IDENTITY_SECRET).update(identity).digest("hex");
  return res.json({ identity, signature });
});

require('./client')(app, pool);
app.listen(PORT, () => console.log("JV Fish browser service listening on " + PORT));
process.on("SIGTERM", async () => { if (pool) await pool.end().catch(() => {}); process.exit(0); });
