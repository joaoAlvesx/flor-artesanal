import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const status = JSON.parse(
  execFileSync("npx", ["--yes", "supabase@latest", "status", "-o", "json"], { encoding: "utf8" }),
);
assert.equal(status.API_URL, "http://127.0.0.1:54321");
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const client = () => createClient(status.API_URL, status.PUBLISHABLE_KEY || status.ANON_KEY, options);
const admin = createClient(status.API_URL, status.SECRET_KEY || status.SERVICE_ROLE_KEY, options);
const anon = client();
const users = [];
const order = randomUUID();
const product = randomUUID();
const paths = [];
const otherProducer = randomUUID();
async function ok(request) {
  const { data, error } = await request;
  if (error) throw error;
  return data;
}
async function account() {
  const email = randomUUID() + "@local.test";
  const password = randomUUID();
  const { user } = await ok(
    admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name: "Maria de Souza" },
    }),
  );
  users.push(user.id);
  const db = client();
  await ok(db.auth.signInWithPassword({ email, password }));
  return db;
}
try {
  const owner = await account(),
    other = await account(),
    moderator = await account();
  await ok(admin.from("user_roles").insert({ user_id: users[2], role: "super_admin" }));
  const { id: producer_id } = await ok(admin.from("producers").select("id").limit(1).single());
  await ok(
    admin.from("products").insert({
      id: product,
      name: "Mel de teste",
      producer_id,
      category: "teste",
      price: 1,
      checkout_status: "paused",
    }),
  );
  await ok(
    admin.from("orders").insert({
      id: order,
      customer_id: users[0],
      customer_snapshot: {},
      shipping_address_snapshot: {},
      idempotency_key: order,
    }),
  );
  const item = await ok(
    admin
      .from("order_items")
      .insert({
        order_id: order,
        producer_id,
        product_id: product,
        product_name: "Mel de teste",
        product_snapshot: {},
        quantity: 1,
        unit_price_cents: 100,
      })
      .select("id,review_folder")
      .single(),
  );
  const { id: shipment } = await ok(
    admin
      .from("shipments")
      .insert({ order_id: order, producer_id, origin_address_snapshot: {}, destination_address_snapshot: {} })
      .select("id")
      .single(),
  );
  const write = (db, images = []) =>
    db.rpc("create_product_review", { target_item: item.id, stars: 4, body: "Gostei", images });
  await ok(
    admin.from("producers").insert({ id: otherProducer, slug: "teste-" + otherProducer, name: "Segunda loja" }),
  );
  await ok(
    admin.from("shipments").insert({
      order_id: order,
      producer_id: otherProducer,
      status: "delivered",
      origin_address_snapshot: {},
      destination_address_snapshot: {},
    }),
  );
  assert.deepEqual(await ok(owner.rpc("reviewable_items", { target_order: order })), []);
  assert((await write(owner)).error);
  await ok(admin.from("shipments").update({ status: "delivered" }).eq("id", shipment));
  assert((await write(other)).error);
  const path = item.review_folder + "/" + randomUUID() + ".jpg";
  paths.push(path);
  const upload = (db) =>
    db.storage.from("review-images").upload(path, new Blob(["teste"], { type: "image/jpeg" }));
  assert((await upload(other)).error);
  const invalidPath = item.review_folder + "/" + randomUUID() + ".png";
  paths.push(invalidPath);
  assert((await owner.storage.from("review-images").upload(invalidPath, new Blob(["teste"], { type: "image/jpeg" }))).error);
  await ok(upload(owner));
  await ok(other.storage.from("review-images").remove([path]));
  assert.equal(
    (await write(owner, [randomUUID() + "/" + randomUUID() + ".webp"])).error?.message,
    "INVALID_REVIEW_PHOTO",
  );
  const row = await ok(write(owner, [path]).single());
  assert.equal((await write(owner)).error?.code, "23505");
  for (const invalid of [
    { rating: 0 },
    { rating: 6 },
    { comment: "a".repeat(1001) },
    { photos: Array(4).fill(path) },
    { photos: [[path]] },
  ]) {
    assert.equal((await owner.from("product_reviews").update(invalid).eq("id", row.id)).error?.code, "23514");
  }
  assert.deepEqual(
    await ok(other.from("product_reviews").update({ rating: 1 }).eq("id", row.id).select("id")),
    [],
  );
  assert((await other.rpc("set_review_hidden", { review_id: row.id, hide: true })).error);
  const visible = () => ok(anon.from("catalog_reviews").select("*").eq("product_id", product));
  const stats = () =>
    ok(anon.from("catalog_products").select("review_count,average_rating").eq("id", product).single());
  const [published] = await visible();
  assert.deepEqual(Object.keys(published).sort(), [
    "comment",
    "created_at",
    "display_name",
    "id",
    "photos",
    "product_id",
    "rating",
  ]);
  for (const secret of [...users, order, item.id, "Souza", "@"])
    assert(!JSON.stringify(published).includes(secret));
  assert.equal(published.display_name, "Maria S.");
  assert.equal((await anon.from("product_reviews").select("*")).error?.code, "42501");
  assert.deepEqual(await stats(), { review_count: 1, average_rating: 4 });
  await ok(moderator.rpc("set_review_hidden", { review_id: row.id, hide: true }));
  assert.deepEqual(await visible(), []);
  assert.deepEqual(await stats(), { review_count: 0, average_rating: null });
  await ok(owner.from("product_reviews").update({ rating: 5, photos: [] }).eq("id", row.id).select().single());
  await ok(owner.storage.from("review-images").remove([path]));
  assert.deepEqual(await ok(admin.storage.from("review-images").list(item.review_folder)), []);
  assert.deepEqual(await visible(), []);
  await ok(moderator.rpc("set_review_hidden", { review_id: row.id, hide: false }));
  assert.deepEqual(await stats(), { review_count: 1, average_rating: 5 });
  await ok(owner.from("product_reviews").delete().eq("id", row.id).select().single());
  assert.deepEqual(await visible(), []);

  // Ocultar vale para o item: apagar e publicar de novo não reexibe
  const again = await ok(write(owner).single());
  await ok(moderator.rpc("set_review_hidden", { review_id: again.id, hide: true }));
  await ok(owner.from("product_reviews").delete().eq("id", again.id).select().single());
  const republished = await ok(write(owner).single());
  assert.equal(republished.hidden, true);
  assert.deepEqual(await visible(), []);
  await ok(owner.from("product_reviews").delete().eq("id", republished.id).select().single());

  // Cota: no máximo 6 arquivos por item, mesmo sem avaliação publicada e com envios simultâneos
  assert.deepEqual(await ok(admin.storage.from("review-images").list(item.review_folder)), []);
  const burst = Array.from({ length: 9 }, () => item.review_folder + "/" + randomUUID() + ".webp");
  paths.push(...burst);
  const results = await Promise.all(
    burst.map((extra) => owner.storage.from("review-images").upload(extra, new Blob(["teste"], { type: "image/webp" }))),
  );
  assert.equal(results.filter((r) => !r.error).length, 6);
  assert.equal((await ok(admin.storage.from("review-images").list(item.review_folder))).length, 6);
  console.log("✓ Entrega por item, autoria, unicidade, fotos, privacidade da vitrine, média e moderação.");
  console.log("✓ Moderação persiste ao republicar; cota de 6 arquivos por item.");
} finally {
  if (paths.length) await ok(admin.storage.from("review-images").remove(paths));
  await ok(admin.from("orders").delete().eq("id", order));
  await ok(admin.from("producers").delete().eq("id", otherProducer));
  await ok(admin.from("products").delete().eq("id", product));
  for (const id of users) await ok(admin.auth.admin.deleteUser(id));
  if (users.length) await ok(admin.from("customer_profiles").delete().in("id", users));
}
