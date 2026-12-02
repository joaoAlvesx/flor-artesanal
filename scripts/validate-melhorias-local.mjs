import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const status = JSON.parse(execFileSync("npx", ["--yes", "supabase@latest", "status", "-o", "json"], { encoding: "utf8" }));
assert.equal(status.API_URL, "http://127.0.0.1:54321");
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(status.API_URL, status.SECRET_KEY || status.SERVICE_ROLE_KEY, opts);

async function ok(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

async function checkClaim(minutes) {
  const requestId = randomUUID();
  const dataId = randomUUID();
  const timestamp = String(Math.floor(Date.now() / 1000));
  const manifest = `id:${dataId};request-id:${requestId};ts:${timestamp};`;
  const signature = createHmac("sha256", "phase5-local-webhook-secret").update(manifest).digest("hex");
  const claimedAt = new Date(Date.now() - minutes * 60000);
  const { id } = await ok(service.from("webhook_events").insert({
    provider: "mercado_pago", external_event_id: requestId, event_type: "test", status: "processing",
    processing_attempts: 1, payload: {}, signature_valid: true, claimed_at: claimedAt.toISOString(),
    received_at: new Date(Date.now() - 3600000).toISOString(),
  }).select("id").single());
  try {
    // Evento sem efeito financeiro: se for reivindicado, termina como ignorado.
    const response = await fetch(status.API_URL + "/functions/v1/mercadopago-webhook?data.id=" + dataId, {
      method: "POST", headers: { "content-type": "application/json", "x-request-id": requestId, "x-signature": `ts=${timestamp},v1=${signature}` },
      body: JSON.stringify({ type: "test" }),
    });
    assert.equal(response.status, 200);
    const result = await response.json();
    const row = await ok(service.from("webhook_events").select("claimed_at,status,processing_attempts").eq("id", id).single());
    if (minutes === 10) {
      assert.equal(result.ignored, true);
      assert.equal(row.status, "ignored");
      assert.equal(row.processing_attempts, 2);
      assert(Date.parse(row.claimed_at) > claimedAt.getTime());
    } else {
      assert.equal(result.processing, true);
      assert.equal(row.status, "processing");
      assert.equal(row.processing_attempts, 1);
      assert.equal(Date.parse(row.claimed_at), claimedAt.getTime());
    }
  } finally {
    await ok(service.from("webhook_events").delete().eq("id", id));
  }
}

await checkClaim(10);
await checkClaim(1);
console.log("✓ Webhook retoma a reivindicação vencida e preserva a recente");
