// Painel "Pedidos": quem pode listar e marcar envios como enviado/entregue, e o efeito na avaliação.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const status = JSON.parse(execFileSync("npx", ["--yes", "supabase@latest", "status", "-o", "json"], { encoding: "utf8" }));
assert.equal(status.API_URL, "http://127.0.0.1:54321");
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const client = () => createClient(status.API_URL, status.PUBLISHABLE_KEY || status.ANON_KEY, options);
const admin = createClient(status.API_URL, status.SECRET_KEY || status.SERVICE_ROLE_KEY, options);
const users = [];
const order = randomUUID();
const otherProducer = randomUUID();
const product = randomUUID();
const otherProduct = randomUUID();
async function ok(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
async function login(email, password) {
  const db = client();
  await ok(db.auth.signInWithPassword({ email, password }));
  return db;
}
async function account(role) {
  const email = randomUUID() + "@local.test";
  const password = randomUUID();
  const { user } = await ok(admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name: "Ana Lima" } }));
  users.push(user.id);
  if (role) await ok(admin.from("user_roles").insert({ user_id: user.id, role }));
  return { id: user.id, db: await login(email, password) };
}
const mark = (db, shipment, next) => db.rpc("set_shipment_status", { target_shipment: shipment, next_status: next });
const message = async (request) => (await request).error?.message;

try {
  const customer = await account();
  const otherCustomer = await account();
  const superAdmin = await account("super_admin");
  const producer = await login("produtor@local.test", "TesteLocal123!");
  const { id: producerId } = await ok(admin.from("producers").select("id").eq("slug", "produtor-de-teste").single());
  await ok(admin.from("producers").insert({ id: otherProducer, slug: "teste-" + otherProducer, name: "Outra loja" }));
  await ok(admin.from("products").insert({ id: otherProduct, name: "Queijo", producer_id: otherProducer, category: "teste", price: 1, checkout_status: "paused" }));
  await ok(admin.from("products").insert({ id: product, name: "Mel", producer_id: producerId, category: "teste", price: 1, checkout_status: "paused" }));
  await ok(admin.from("orders").insert({ id: order, customer_id: customer.id, customer_snapshot: {}, shipping_address_snapshot: {},
    idempotency_key: order, status: "awaiting_payment" }));
  const item = await ok(admin.from("order_items").insert({ order_id: order, producer_id: producerId, product_id: product,
    product_name: "Mel", product_snapshot: {}, quantity: 2, unit_price_cents: 100 }).select("id").single());
  const otherItem = await ok(admin.from("order_items").insert({ order_id: order, producer_id: otherProducer, product_id: otherProduct,
    product_name: "Queijo", product_snapshot: {}, quantity: 1, unit_price_cents: 100 }).select("id").single());
  const destination = { recipient_name: "Ana Lima", city: "Jardim", state: "MS", street: "Rua Secreta", number: "10", postal_code: "79240000" };
  const own = (await ok(admin.from("shipments").insert({ order_id: order, producer_id: producerId, status: "label_created",
    origin_address_snapshot: {}, destination_address_snapshot: destination }).select("id").single())).id;
  const foreign = (await ok(admin.from("shipments").insert({ order_id: order, producer_id: otherProducer,
    origin_address_snapshot: {}, destination_address_snapshot: destination }).select("id").single())).id;
  const listed = async (db) => (await ok(db.rpc("list_fulfillment_shipments"))).filter((row) => [own, foreign].includes(row.shipment_id));

  const customerShipments = (db) => db.rpc("customer_shipments", { target_order: order });
  assert.deepEqual(await ok(customerShipments(customer.db)), []);
  // Pedido não pago: fora da lista e não pode ser marcado
  assert.deepEqual(await listed(producer), []);
  assert.equal(await message(mark(producer, own, "shipped")), "ORDER_NOT_PAID");
  await ok(admin.from("orders").update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", order));

  // Cliente e anônimo não veem nem marcam
  assert.deepEqual(await listed(customer.db), []);
  assert.equal(await message(mark(customer.db, own, "delivered")), "SHIPMENT_NOT_FOUND");
  assert((await client().rpc("list_fulfillment_shipments")).error);
  assert((await mark(client(), own, "delivered")).error);

  // Produtor: só o envio dele, com o mínimo de dados (sem rua, número, CEP)
  const [row] = await listed(producer);
  assert.equal((await listed(producer)).length, 1);
  assert.equal(row.shipment_id, own);
  assert.equal(row.recipient_name, "Ana Lima");
  assert.equal(row.destination, "Jardim - MS");
  assert.deepEqual(row.items, [{ name: "Mel", quantity: 2 }]);
  assert(!JSON.stringify(row).includes("Rua Secreta") && !JSON.stringify(row).includes("79240000"));
  assert.equal(await message(mark(producer, foreign, "shipped")), "SHIPMENT_NOT_FOUND");
  assert.equal(await message(mark(producer, own, "cancelled")), "INVALID_SHIPMENT_STATUS");

  assert.deepEqual(await ok(customerShipments(otherCustomer.db)), []);
  assert((await customerShipments(client())).error);
  const customerRows = await ok(customerShipments(customer.db));
  assert.equal(customerRows.length, 2);
  for (const shipment of customerRows) {
    assert.equal(shipment.order_id, order);
    assert.deepEqual(Object.keys(shipment).sort(), [
      "carrier", "delivered_at", "order_id", "producer_name", "service_name", "shipped_at", "status", "tracking_code",
    ]);
  }

  // Antes da entrega o cliente não avalia; depois, sim
  assert.deepEqual(await ok(customer.db.rpc("reviewable_items", { target_order: order })), []);
  await ok(mark(producer, own, "shipped"));
  assert.equal(await message(mark(producer, own, "shipped")), "INVALID_SHIPMENT_TRANSITION");
  await ok(mark(producer, own, "delivered"));
  assert.equal(await message(mark(producer, own, "delivered")), "INVALID_SHIPMENT_TRANSITION");
  assert.equal(await message(mark(producer, own, "shipped")), "INVALID_SHIPMENT_TRANSITION");
  const saved = await ok(admin.from("shipments").select("status,shipped_at,delivered_at").eq("id", own).single());
  assert.equal(saved.status, "delivered");
  assert(saved.shipped_at && saved.delivered_at);
  const delivered = (await ok(customerShipments(customer.db))).find(s => s.status === "delivered");
  assert.equal(delivered?.delivered_at, saved.delivered_at);
  // Só o item da remessa entregue fica liberado; o da outra loja ainda não
  assert.deepEqual((await ok(customer.db.rpc("reviewable_items", { target_order: order }))).map((r) => r.item_id), [item.id]);

  // Nenhuma rotina faz a remessa entregue voltar atrás (ex.: impressão de etiqueta, falha de rastreio)
  await ok(admin.from("shipments").update({ status: "label_created" }).eq("id", own));
  await ok(admin.from("shipments").update({ status: "label_error", label_error: "TRACKING_FAILED" }).eq("id", own));
  const kept = await ok(admin.from("shipments").select("status,label_error").eq("id", own).single());
  assert.deepEqual(kept, { status: "delivered", label_error: null });

  // Super admin vê os dois e marca o de outra loja direto como entregue
  assert.equal((await listed(superAdmin.db)).length, 2);
  await ok(mark(superAdmin.db, foreign, "delivered"));
  assert.deepEqual((await ok(customer.db.rpc("reviewable_items", { target_order: order }))).map((r) => r.item_id).sort(),
    [item.id, otherItem.id].sort());

  const events = await ok(admin.from("order_events").select("event_type,actor_id").eq("order_id", order).like("event_type", "shipment_marked_%").order("id"));
  assert.deepEqual(events.map((e) => e.event_type), ["shipment_marked_shipped", "shipment_marked_delivered", "shipment_marked_delivered"]);
  assert.equal(events[2].actor_id, superAdmin.id);
  console.log("✓ Só pedidos pagos; produtor só os dele, sem endereço completo; cliente não marca; transições só avançam; entrega libera avaliação; histórico registrado.");
} finally {
  await ok(admin.from("orders").delete().eq("id", order));
  await ok(admin.from("products").delete().in("id", [product, otherProduct]));
  await ok(admin.from("producers").delete().eq("id", otherProducer));
  for (const id of users) await ok(admin.auth.admin.deleteUser(id));
  if (users.length) await ok(admin.from("customer_profiles").delete().in("id", users));
}
