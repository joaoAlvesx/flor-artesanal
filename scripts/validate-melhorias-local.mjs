import { LEGAL_VERSION } from "../supabase/functions/_shared/legal-version.ts";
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

const customer = createClient(status.API_URL, status.PUBLISHABLE_KEY || status.ANON_KEY, opts);
const { user } = await ok(customer.auth.signInWithPassword({ email: "cliente@local.test", password: "TesteLocal123!" }));
const producer = "10000000-0000-4000-8000-000000000001";
const address = { street: "Rua de teste", city: "Jardim", state: "MS" };

async function paidOrder(paidAt) {
  return ok(service.from("orders").insert({
    customer_id: user.id, status: "paid", paid_at: paidAt, idempotency_key: randomUUID(),
    customer_snapshot: { phone: "67977777777" }, shipping_address_snapshot: address,
    subtotal_amount_cents: 100, total_amount_cents: 100,
  }).select("id").single());
}

async function checkRefund(shipmentStatus, processing) {
  const { id: order } = await paidOrder(new Date().toISOString());
  const product = randomUUID();
  try {
    await ok(service.from("products").insert({ id: product, producer_id: producer, name: "Teste de estorno", category: "Teste", price: 1, stock_quantity: 3 }));
    const item = await ok(service.from("order_items").insert({ order_id: order, product_id: product, producer_id: producer,
      product_name: "Teste de estorno", product_snapshot: {}, unit_price_cents: 100, quantity: 1 }).select("id").single());
    await ok(service.from("inventory_reservations").insert({ order_id: order, order_item_id: item.id, product_id: product,
      quantity: 1, status: "converted", expires_at: new Date().toISOString() }));
    const shipment = await ok(service.from("shipments").insert({ order_id: order, producer_id: producer, status: shipmentStatus,
      origin_address_snapshot: address, destination_address_snapshot: address }).select("id").single());
    await ok(service.from("fulfillment_jobs").insert({ order_id: order, shipment_id: shipment.id, job_type: "purchase_label",
      status: processing ? "processing" : "pending", idempotency_key: randomUUID() }));
    const attempt = await ok(service.from("payment_attempts").insert({ order_id: order, status: "approved", amount_cents: 100,
      idempotency_key: randomUUID() }).select("id").single());
    await ok(service.from("orders").update({ paid_payment_attempt_id: attempt.id }).eq("id", order));
    assert.equal(await ok(service.rpc("record_payment_state", {
      target_order_id: order, target_payment_attempt_id: attempt.id, external_order_id: "", external_payment_id: "",
      external_status: "refunded", external_status_detail: "refunded", sanitized_response: {},
    })), "refunded");
    for (const [table, expected] of [
      ["shipments", processing ? shipmentStatus : "cancelled"],
      ["fulfillment_jobs", processing ? "processing" : "cancelled"],
      ["inventory_reservations", processing ? "converted" : "released"],
    ]) {
      const row = await ok(service.from(table).select("status").eq("order_id", order).single());
      assert.equal(row.status, expected, table);
    }
    const { stock_quantity } = await ok(service.from("products").select("stock_quantity").eq("id", product).single());
    assert.equal(stock_quantity, processing ? 3 : 4);
    const events = await ok(service.from("order_events").select("payload").eq("order_id", order).eq("event_type", "refund_after_label"));
    assert.equal(events.length, processing ? 1 : 0);
    if (processing) assert.equal(events[0].payload.requires_admin_attention, true);
  } finally {
    await ok(service.from("payment_attempts").delete().eq("order_id", order));
    await ok(service.from("orders").delete().eq("id", order));
    await ok(service.from("products").delete().eq("id", product));
  }
}
for (const state of ["pending", "quoted", "label_pending"]) await checkRefund(state, false);
await checkRefund("label_pending", true);
console.log("✓ Estorno cancela remessas sem etiqueta e recompõe estoque; job em processamento exige revisão");

for (const [version, message] of [["2099-01-01", /FUTURE_LEGAL_VERSION/], ["abc", /INVALID_LEGAL_VERSION/], ["2025-02-29", /INVALID_LEGAL_VERSION/]]) {
  const { error } = await customer.rpc("accept_legal_documents", { target_version: version });
  assert.match(error?.message ?? "", message);
}
await ok(customer.rpc("accept_legal_documents", { target_version: LEGAL_VERSION }));
const proofs = await ok(customer.from("consent_records").select("document").eq("user_id", user.id).eq("version", LEGAL_VERSION));
assert.deepEqual(proofs.map(proof => proof.document).sort(), ["privacy", "terms"]);
console.log("✓ Aceite recusa versão futura, formato inválido e data inexistente; aceita a versão vigente");

// Referência passada para não antecipar a limpeza de outros pedidos do seed.
const asOf = Date.UTC(2025, 0, 1);
const orders = [];
try {
  for (const days of [140, 130]) {
    const { id } = await paidOrder(new Date(asOf - days * 86400000).toISOString());
    orders.push(id);
    await ok(service.from("shipments").insert({ order_id: id, producer_id: producer,
      origin_address_snapshot: address, destination_address_snapshot: address }));
  }
  await ok(service.rpc("anonymize_expired_delivery_data", { as_of: new Date(asOf).toISOString() }));
  for (const [index, id] of orders.entries()) {
    const row = await ok(service.from("orders").select("address_anonymized_at, shipping_address_snapshot, customer_snapshot").eq("id", id).single());
    assert.equal(Boolean(row.address_anonymized_at), index === 0);
    assert.deepEqual(row.shipping_address_snapshot, index === 0 ? { city: address.city, state: address.state } : address);
    assert.equal("phone" in row.customer_snapshot, index === 1);
  }
  console.log("✓ Sem entrega confirmada, o pedido de 140 dias é anonimizado e o de 130 dias mantém o endereço");
} finally {
  if (orders.length) await ok(service.from("orders").delete().in("id", orders));
}
