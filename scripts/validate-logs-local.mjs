// Requer seed local e Edge Functions servidas com as configurações mock da fase 5.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { createClient } from "@supabase/supabase-js";
import { LEGAL_VERSION } from "../supabase/functions/_shared/legal-version.ts";

const status = JSON.parse(execFileSync("npx", ["--yes", "supabase@latest", "status", "-o", "json"], { encoding: "utf8" }));
assert.equal(status.API_URL, "http://127.0.0.1:54321");
const key = status.PUBLISHABLE_KEY || status.ANON_KEY;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(status.API_URL, status.SECRET_KEY || status.SERVICE_ROLE_KEY, opts);
const anon = createClient(status.API_URL, key, opts);
const customer = createClient(status.API_URL, key, opts);

async function ok(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

async function invoke(name, body, token, expected) {
  const headers = { apikey: key, "Content-Type": "application/json", "User-Agent": "x".repeat(320) };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(status.API_URL + "/functions/v1/" + name, {
    method: "POST", headers, body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  assert.equal(response.status, expected, name + " (" + (payload?.error?.code ?? response.status) + ")");
  return payload;
}

function monthsAgo(months) {
  const date = new Date();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - months);
  return date.toISOString();
}

const email = "logs-" + randomUUID() + "@local.test";
const password = randomUUID();
const { user } = await ok(admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { terms_version: LEGAL_VERSION } }));
const logs = event => admin.from("access_logs").select("*").eq("user_id", user.id).eq("event", event);
try {
  const { session } = await ok(customer.auth.signInWithPassword({ email, password }));
  const token = session.access_token;
  await Promise.all([1, 2].map(() => invoke("access-log", { event: "login" }, token, 204)));
  await invoke("access-log", { event: "login" }, token, 204);
  const rows = await ok(logs("login"));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].user_agent, "x".repeat(300));
  assert(rows[0].ip === null || isIP(rows[0].ip));
  console.log("✓ Login registrado uma vez, IP válido ou nulo e navegador limitado a 300 caracteres");

  await invoke("access-log", { event: "login" }, null, 401);
  await invoke("access-log", { event: "checkout" }, token, 400);
  await invoke("access-log", { event: "admin_access" }, token, 403);
  console.log("✓ Endpoint exige autenticação, evento permitido e papel para acesso ao painel");

  for (const client of [anon, customer]) {
    const read = await client.from("access_logs").select("id");
    assert.equal(read.error?.code, "42501");
    const write = await client.from("access_logs").insert({ user_id: user.id, event: "login" });
    assert.equal(write.error?.code, "42501");
    assert.equal((await client.rpc("delete_old_access_logs")).error?.code, "42501");
  }
  console.log("✓ Leitura, escrita e expurgo bloqueados para clientes");

  await ok(customer.from("customer_profiles").update({ full_name: "Cliente teste", phone: "67977777777", tax_id: "12345678909" }).eq("id", user.id));
  const address = await ok(customer.from("customer_addresses").insert({ customer_id: user.id, recipient_name: "Teste", recipient_phone: "67977777777",
    postal_code: "79240000", street: "Rua teste", number: "10", neighborhood: "Centro", city: "Jardim", state: "MS" }).select("id").single());
  const quote = await invoke("shipping-quotes", { postalCode: "79240000", items: [{ productId: "20000000-0000-4000-8000-000000000001", quantity: 1 }] }, token, 200);
  const selections = quote.groups.map(group => ({ producerId: group.producerId, serviceId: group.options[0].serviceId }));
  const checkout = await invoke("checkout-session", { quoteSessionId: quote.quoteSessionId, addressId: address.id, selections, idempotencyKey: randomUUID() }, token, 200);
  assert(checkout.order?.id);
  assert.equal((await ok(logs("checkout"))).length, 1);
  console.log("✓ Cotação e criação do pedido geram registro de checkout");

  const retained = await ok(admin.from("access_logs").insert([7, 5].map(months => ({
    user_id: user.id, event: "payment", created_at: monthsAgo(months),
  }))).select("id, created_at").order("created_at"));
  assert((await ok(admin.rpc("delete_old_access_logs"))) >= 1);
  assert.deepEqual((await ok(logs("payment"))).map(row => row.id), [retained[1].id]);
  console.log("✓ Expurgo remove registro de sete meses e preserva o de cinco meses");

  const projectId = readFileSync("supabase/config.toml", "utf8").match(/^project_id\s*=\s*"([^"]+)"/m)[1];
  const job = execFileSync("docker", ["exec", "supabase_db_" + projectId, "psql", "-U", "postgres", "-tAc",
    "select schedule from cron.job where active and jobname = 'delete-old-access-logs' and command like '%public.delete_old_access_logs()%';"], { encoding: "utf8" }).trim();
  assert.equal(job, "47 3 * * *");
  console.log("✓ Job diário de retenção ativo às 03:47 UTC");
} finally {
  await ok(admin.from("orders").delete().eq("customer_id", user.id));
  await ok(admin.from("shipping_quote_sessions").delete().eq("customer_id", user.id));
  await ok(admin.from("consent_records").delete().eq("user_id", user.id));
  await ok(admin.auth.admin.deleteUser(user.id));
  await ok(admin.from("customer_profiles").delete().eq("id", user.id));
  await ok(admin.from("access_logs").delete().eq("user_id", user.id));
}
