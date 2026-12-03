// Rodar com a migration aplicada, o catálogo de teste e account-data servida no Supabase local.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const status = JSON.parse(execFileSync("npx", ["--yes", "supabase@latest", "status", "-o", "json"], { encoding: "utf8" }));
const api = new URL(status.API_URL);
assert.equal(api.hostname, "127.0.0.1");
assert.equal(api.protocol, "http:");
const key = status.PUBLISHABLE_KEY || status.ANON_KEY;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(api.origin, status.SECRET_KEY || status.SERVICE_ROLE_KEY, options);
const ids = [];
const orders = [];
const photos = [];
const consentIds = [];
const version = "2026-12-01";
async function ok(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
async function customer() {
  const email = `pc04-${randomUUID()}@local.test`;
  const password = randomUUID();
  const { user } = await ok(admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { terms_version: version } }));
  ids.push(user.id);
  const client = createClient(api.origin, key, options);
  const { session } = await ok(client.auth.signInWithPassword({ email, password }));
  return { client, email, id: user.id, token: session.access_token };
}
async function invoke(owner, body, expected) {
  const response = await fetch(new URL("/functions/v1/account-data", api), {
    method: "POST", headers: { apikey: key, Authorization: `Bearer ${owner.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  assert.equal(response.status, expected, `account-data ${body.action}: ${response.status} (${result.error?.code ?? "sem código"})`);
  return result;
}
const location = { city: "Jardim", state: "MS" };
const address = { ...location, recipient_name: "Cliente teste", recipient_phone: "67977777777",
  postal_code: "79240000", street: "Rua teste", number: "10", neighborhood: "Centro" };
async function order(owner, state) {
  const id = randomUUID();
  await ok(admin.from("orders").insert({ id, customer_id: owner.id, status: state,
    customer_snapshot: { name: "Cliente teste", email: owner.email, phone: address.recipient_phone, tax_id: "98765432100" },
    shipping_address_snapshot: address, subtotal_amount_cents: 2500, total_amount_cents: 2500,
    idempotency_key: id, paid_at: state === "paid" ? new Date().toISOString() : null,
    inventory_expires_at: state === "awaiting_payment" ? new Date(Date.now() + 1800000).toISOString() : null }));
  orders.push(id);
  return id;
}
try {
  const owner = await customer();
  const other = await customer();
  const paid = await order(owner, "paid");
  const otherOrder = await order(other, "paid");
  const { id: productId, producer_id } = await ok(admin.from("products").select("id,producer_id").not("producer_id","is",null).limit(1).single());
  const item = await ok(admin.from("order_items").insert({ order_id: paid, product_id: productId, producer_id, product_name: "Mel teste",
    product_snapshot: {}, unit_price_cents: 2500, quantity: 1 }).select("id,review_folder").single());
  await ok(admin.from("shipments").insert({ order_id: paid, producer_id, status: "delivered", origin_address_snapshot: location,
    destination_address_snapshot: address, provider_metadata: { address }, label_url: "https://example.invalid/etiqueta" }));
  await ok(admin.from("customer_addresses").insert({ customer_id: owner.id, ...address }));
  await ok(admin.from("shipping_quote_sessions").insert({ customer_id: owner.id, destination_postal_code: address.postal_code,
    cart_fingerprint: "a".repeat(64), cart_snapshot: [], quotes_snapshot: [], expires_at: new Date(Date.now()+60000).toISOString() }));
  const consents = await ok(admin.from("consent_records").select("id").eq("user_id", owner.id));
  assert.equal(consents.length, 2);
  consentIds.push(...consents.map(row => row.id));

  const path = item.review_folder + "/" + randomUUID() + ".webp";
  photos.push(path);
  const bucket = "review-images";
  await ok(owner.client.storage.from(bucket).upload(path, new Blob(["teste"], { type: "image/webp" })));
  const review = await ok(owner.client.rpc("create_product_review", { target_item: item.id, stars: 5, body: "Muito bom", images: [path] }).single());
  const data = await invoke(owner, { action: "export" }, 200);
  assert.equal(data.reviews.length, 1);
  assert.equal(data.reviews[0].comment, "Muito bom");
  assert.deepEqual(data.reviews[0].photos, [path]);
  assert.equal(data.profile.email, owner.email);
  assert.equal(data.addresses.length, 1);
  assert.equal(data.addresses[0].customer_id, owner.id);
  assert.equal(data.orders.length, 1);
  assert.equal(data.orders[0].id, paid);
  assert.equal(data.orders[0].items[0].product_name, "Mel teste");
  assert.equal(data.consent_records.length, 2);
  for (const excluded of [other.email, other.id, otherOrder, '"provider_response"']) assert(!JSON.stringify(data).includes(excluded));
  await Promise.all([invoke(owner, { action: "export" }, 200), invoke(owner, { action: "export" }, 200)]);
  await invoke(owner, { action: "export" }, 429);
  console.log("✓ Exportação isolada com itens e aceites; quarta exportação recusada.");

  const forbidden = await owner.client.rpc("anonymize_customer", { target_customer_id: owner.id });
  assert.equal(forbidden.error?.code, "42501");
  await invoke(owner, { action: "delete", confirmEmail: other.email }, 400);
  const pending = await order(owner, "awaiting_payment");
  const remove = { action: "delete", confirmEmail: owner.email };
  assert.equal((await invoke(owner, remove, 409)).error.code, "CHECKOUT_IN_PROGRESS");
  assert.equal((await ok(admin.auth.admin.getUserById(owner.id))).user.email, owner.email);
  assert.equal((await ok(admin.from("customer_profiles").select("email").eq("id", owner.id).single())).email, owner.email);
  await ok(admin.from("orders").update({ status: "expired" }).eq("id", pending));
  await invoke(owner, remove, 200);
  assert.equal((await admin.auth.admin.getUserById(owner.id)).error?.status, 404);
  await ok(admin.rpc("anonymize_customer", { target_customer_id: owner.id }));
  assert.deepEqual(await ok(other.client.from("catalog_reviews").select("id").eq("id", review.id)), []);
  assert.deepEqual(await ok(admin.storage.from(bucket).list(item.review_folder)), []);
  const profile = await ok(admin.from("customer_profiles").select("*").eq("id", owner.id).single());
  assert(profile.anonymized_at);
  assert.deepEqual([profile.full_name, profile.email, profile.phone, profile.tax_id, profile.auth_user_id],
    ["Cliente removido", null, null, null, null]);
  const retained = await ok(admin.from("orders").select("*").eq("id", paid).single());
  assert.deepEqual(retained.customer_snapshot, { name: "Cliente teste", tax_id: "98765432100", anonymized_at: profile.anonymized_at });
  assert.deepEqual(retained.shipping_address_snapshot, location);
  assert.equal(retained.total_amount_cents, 2500);
  assert.equal((await ok(admin.from("order_items").select("line_total_cents").eq("order_id",paid).single())).line_total_cents,2500);
  const shipment = await ok(admin.from("shipments").select("destination_address_snapshot,label_url,provider_metadata").eq("order_id",paid).single());
  assert.deepEqual(shipment,{ destination_address_snapshot:location,label_url:null,provider_metadata:{} });
  for (const table of ["customer_addresses","shipping_quote_sessions"]) {
    assert.deepEqual(await ok(admin.from(table).select("id").eq("customer_id",owner.id)),[]);
  }
  const events = await ok(admin.from("order_events").select("order_id").in("order_id",[paid,pending]).eq("event_type","customer_anonymized"));
  assert.deepEqual(events.map(e=>e.order_id).sort(),[paid,pending].sort());
  const proofs = await ok(admin.from("consent_records").select("user_id").in("id",consentIds));
  assert.deepEqual(proofs,[{user_id:null},{user_id:null}]);
  assert.equal((await ok(admin.from("orders").select("customer_snapshot").eq("id",otherOrder).single())).customer_snapshot.email,other.email);
  console.log("✓ Exclusão confirmada, proteção do checkout, minimização fiscal, aceites preservados e repetição idempotente.");
} finally {
  // Apenas fixtures desta execução; guarde os IDs de aceite antes de apagar o Auth.
  if (ids.length) consentIds.push(...(await ok(admin.from("consent_records").select("id").in("user_id",ids))).map(c=>c.id));
  if (photos.length) await ok(admin.storage.from("review-images").remove(photos));
  if (orders.length) await ok(admin.from("orders").delete().in("id", orders));
  if (consentIds.length) await ok(admin.from("consent_records").delete().in("id", consentIds));
  for (const id of ids) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error && error.status !== 404) throw error;
  }
  if (ids.length) await ok(admin.from("customer_profiles").delete().in("id", ids));
}
