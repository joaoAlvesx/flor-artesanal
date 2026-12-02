// Requer o seed local e checkout-session servida em modo de teste.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID, randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { LEGAL_VERSION } from "../supabase/functions/_shared/legal-version.ts";

const status = JSON.parse(execFileSync("npx", ["--yes", "supabase@latest", "status", "-o", "json"], { encoding: "utf8" }));
assert.equal(status.API_URL, "http://127.0.0.1:54321");
const key = status.PUBLISHABLE_KEY || status.ANON_KEY;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(status.API_URL, status.SECRET_KEY || status.SERVICE_ROLE_KEY, opts);
const anon = createClient(status.API_URL, key, opts);
const producer = createClient(status.API_URL, key, opts);
const customer = createClient(status.API_URL, key, opts);
const emptyStoreId = randomUUID();
const draftId = randomUUID();
let customerId;

async function ok(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

function syntheticCpf() {
  let digits = "000" + String(randomInt(1, 1000000)).padStart(6, "0");
  for (const weight of [10, 11]) {
    const sum = Array.from(digits).reduce((total, digit, i) => total + Number(digit) * (weight - i), 0);
    digits += (sum * 10 % 11) % 10;
  }
  return digits;
}

try {
  for (const table of ["products", "producers"]) {
    const rows = await ok(anon.from("catalog_" + table).select("*").limit(1));
    assert.equal(rows.length, 1);
    for (const column of ["user_id", "stock_quantity"]) assert(!(column in rows[0]));
    const direct = await anon.from(table).select("id").limit(1);
    if (direct.error) assert.equal(direct.error.code, "42501");
    else assert.equal(direct.data.length, 0);
  }
  console.log("✓ Vitrine pública sem colunas internas, tabelas protegidas");

  await ok(admin.from("producers").insert({ id: emptyStoreId, name: "Sem foto", slug: "teste-" + emptyStoreId }));
  const emptyStore = await ok(admin.from("producers").update({ image: "" }).eq("id", emptyStoreId).select("image").single());
  assert.equal(emptyStore.image, null);
  console.log("✓ Produtor pode salvar o cadastro sem foto");

  await ok(producer.auth.signInWithPassword({ email: "produtor@local.test", password: "TesteLocal123!" }));
  const store = await ok(producer.from("producers").select("id").single());
  await ok(producer.from("products").insert({ id: draftId, producer_id: store.id, checkout_status: "draft",
    name: "Teste catálogo", category: "teste", price: 1 }));
  assert.equal((await ok(anon.from("catalog_products").select("id").eq("id", draftId))).length, 0);
  const image = status.API_URL + "/storage/v1/object/public/catalog-images/products/" + store.id + "/" + draftId + ".webp";
  const rejected = await producer.from("products").update({ image: ["https://exemplo.invalid/x.webp"] }).eq("id", draftId);
  assert.equal(rejected.error?.message, "EXTERNAL_IMAGE_NOT_ALLOWED");
  const edited = await ok(producer.from("products").update({ image: [image] }).eq("id", draftId).select("image").single());
  assert.deepEqual(edited.image, [image]);
  console.log("✓ Rascunho oculto; produtor lê e edita o próprio produto com imagem do Storage");

  const email = "catalogo-" + randomUUID() + "@local.test";
  const password = randomUUID();
  const { user } = await ok(admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { terms_version: LEGAL_VERSION } }));
  customerId = user.id;
  const { session } = await ok(customer.auth.signInWithPassword({ email, password }));
  const profile = () => customer.from("customer_profiles");
  const invalid = await profile().update({ tax_id: "00000000000" }).eq("id", customerId);
  assert.equal(invalid.error?.code, "23514");
  const cpf = syntheticCpf();
  const valid = await ok(profile().update({ tax_id: cpf, full_name: "Cliente teste", phone: "67977777777" }).eq("id", customerId).select("tax_id").single());
  assert.equal(valid.tax_id, cpf);
  console.log("✓ Banco rejeita CPF repetido e aceita CPF sintético com dígitos verificadores");

  const address = await ok(customer.from("customer_addresses").insert({ customer_id: customerId,
    recipient_name: "Cliente teste", recipient_phone: "123", postal_code: "79240000", street: "Rua teste",
    number: "10", neighborhood: "Centro", city: "Jardim", state: "MS" }).select("id").single());
  const response = await fetch(status.API_URL + "/functions/v1/checkout-session", {
    method: "POST", headers: { apikey: key, Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
    body: JSON.stringify({ addressId: address.id, quoteSessionId: randomUUID(), idempotencyKey: randomUUID() }),
  });
  assert.equal(response.status, 409);
  const { error } = await response.json();
  assert.equal(error.code, "ADDRESS_NOT_FOUND");
  assert.match(error.message, /telefone/i);
  console.log("✓ Checkout recusa telefone inválido do destinatário");
} finally {
  await ok(admin.from("products").delete().eq("id", draftId));
  await ok(admin.from("producers").delete().eq("id", emptyStoreId));
  if (customerId) {
    await ok(admin.from("consent_records").delete().eq("user_id", customerId));
    await ok(admin.auth.admin.deleteUser(customerId));
    await ok(admin.from("customer_profiles").delete().eq("id", customerId));
  }
}
