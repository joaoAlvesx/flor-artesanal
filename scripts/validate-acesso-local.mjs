// Valida as correções de acesso da auditoria (PC-08, PC-27, PC-25, PC-36). Rode depois de npm run local:setup.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const PASSWORD = "TesteLocal123!";
const OWN_PRODUCER_ID = "10000000-0000-4000-8000-000000000001";
const OWN_PRODUCT_ID = "20000000-0000-4000-8000-000000000001";
const TINY_PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="), (c) => c.charCodeAt(0));

const failures = [];
// Não para no primeiro erro: cada item da auditoria aparece como ✓ ou ✗.
function assert(condition, message) {
  if (!condition) failures.push(message);
  console.log(`${condition ? "✓" : "✗"} ${message}`);
}

function localStatus() {
  const output = execFileSync("npx", ["--yes", "supabase@latest", "status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  const status = JSON.parse(output);
  assert(status.API_URL?.startsWith("http://127.0.0.1:"), "validação limitada ao Supabase local");
  return status;
}

// Grants não aparecem pelo PostgREST: consulta direta no container do banco local.
function sql(query) {
  const projectId = readFileSync("supabase/config.toml", "utf8").match(/^project_id\s*=\s*"([^"]+)"/m)[1];
  return execFileSync("docker", ["exec", `supabase_db_${projectId}`, "psql", "-U", "postgres", "-tAc", query], {
    encoding: "utf8",
  }).trim();
}

async function signedIn(apiUrl, key, email) {
  const client = createClient(apiUrl, key, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  return { client, userId: data.user.id };
}

async function main() {
  const status = localStatus();
  const publicKey = status.PUBLISHABLE_KEY || status.ANON_KEY;
  const serviceKey = status.SECRET_KEY || status.SERVICE_ROLE_KEY;
  const service = createClient(status.API_URL, serviceKey, { auth: { persistSession: false } });
  const anonymous = createClient(status.API_URL, publicKey, { auth: { persistSession: false } });
  const customer = await signedIn(status.API_URL, publicKey, "cliente@local.test");
  const producer = await signedIn(status.API_URL, publicKey, "produtor@local.test");

  // PC-08
  const { data: before } = await service.from("customer_profiles").select("*").eq("id", customer.userId).single();
  const { error: emailError } = await customer.client
    .from("customer_profiles").update({ email: "trocado@local.test" }).eq("id", customer.userId);
  const { error: createdAtError } = await customer.client
    .from("customer_profiles").update({ created_at: "2000-01-01T00:00:00Z" }).eq("id", customer.userId);
  const { data: afterAttack } = await service.from("customer_profiles").select("email, created_at").eq("id", customer.userId).single();
  assert(
    Boolean(emailError) && Boolean(createdAtError)
      && afterAttack.email === before.email && afterAttack.created_at === before.created_at,
    "cliente não altera email nem created_at do próprio perfil",
  );
  await service.from("customer_profiles").update({ email: before.email, created_at: before.created_at }).eq("id", customer.userId);
  const { data: editable, error: editableError } = await customer.client
    .from("customer_profiles")
    .update({ full_name: before.full_name, phone: before.phone, tax_id: before.tax_id })
    .eq("id", customer.userId)
    .select("id");
  assert(!editableError && editable?.length === 1, "cliente continua editando nome, telefone e CPF/CNPJ");
  const updatableColumns = sql(
    "select string_agg(column_name, ',' order by column_name) from information_schema.column_privileges "
      + "where table_schema = 'public' and table_name = 'customer_profiles' and grantee = 'authenticated' and privilege_type = 'UPDATE'",
  );
  assert(updatableColumns === "full_name,phone,tax_id", `UPDATE de authenticated limitado a full_name, phone e tax_id (${updatableColumns})`);

  // PC-25
  const residual = sql(
    "select count(*) from information_schema.role_table_grants where table_schema = 'public' "
      + "and table_name in ('producers', 'products', 'profiles', 'user_roles') and grantee in ('anon', 'authenticated') "
      + "and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')",
  );
  assert(residual === "0", `anon e authenticated sem TRUNCATE, TRIGGER e REFERENCES no catálogo (${residual} grants)`);

  // PC-36: garante um objeto no bucket para a listagem ter o que mostrar.
  const probePath = `producers/${OWN_PRODUCER_ID}/acesso-probe.png`;
  const { error: probeError } = await service.storage.from("catalog-images")
    .upload(probePath, TINY_PNG, { contentType: "image/png", upsert: true });
  if (probeError) throw probeError;
  try {
    const { data: anonList, error: anonListError } = await anonymous.storage.from("catalog-images").list(`producers/${OWN_PRODUCER_ID}`);
    assert(Boolean(anonListError) || (anonList ?? []).length === 0, "visitante não lista o bucket catalog-images");
    const { data: customerList, error: customerListError } = await customer.client.storage.from("catalog-images").list(`producers/${OWN_PRODUCER_ID}`);
    assert(Boolean(customerListError) || (customerList ?? []).length === 0, "cliente comum não lista o bucket catalog-images");
    const { data: producerList } = await producer.client.storage.from("catalog-images").list(`producers/${OWN_PRODUCER_ID}`);
    assert((producerList ?? []).some((item) => item.name === "acesso-probe.png"), "produtor lista as imagens do próprio produto");
    const publicUrl = anonymous.storage.from("catalog-images").getPublicUrl(probePath).data.publicUrl;
    assert((await fetch(publicUrl)).status === 200, "URL pública da imagem continua acessível");
  } finally {
    await service.storage.from("catalog-images").remove([probePath]);
  }

  // PC-27: tirar o papel corta o acesso mesmo com o vínculo producers.user_id.
  const { data: ownProduct } = await service.from("products").select("name").eq("id", OWN_PRODUCT_ID).single();
  const { data: ownStore } = await service.from("producers").select("name").eq("id", OWN_PRODUCER_ID).single();
  const { error: dropRoleError } = await service.from("user_roles").delete().eq("user_id", producer.userId).eq("role", "producer");
  if (dropRoleError) throw dropRoleError;
  try {
    const { data: updated } = await producer.client
      .from("products").update({ name: ownProduct.name }).eq("id", OWN_PRODUCT_ID).select("id");
    assert((updated ?? []).length === 0, "produtor sem o papel producer não altera o próprio produto");
    const { data: profileUpdate } = await producer.client
      .from("producers").update({ name: ownStore.name }).eq("id", OWN_PRODUCER_ID).select("id");
    assert((profileUpdate ?? []).length === 0, "produtor sem o papel producer não altera a própria loja");
    const { error: uploadError } = await producer.client.storage.from("catalog-images")
      .upload(`producers/${OWN_PRODUCER_ID}/sem-papel.png`, TINY_PNG, { contentType: "image/png" });
    assert(Boolean(uploadError), "produtor sem o papel producer não envia imagens");
  } finally {
    const { error: restoreError } = await service.from("user_roles").upsert({ user_id: producer.userId, role: "producer" }, { onConflict: "user_id,role" });
    if (restoreError) throw restoreError;
    await service.storage.from("catalog-images").remove([`producers/${OWN_PRODUCER_ID}/sem-papel.png`]);
  }
  const { data: restored } = await producer.client
    .from("products").update({ name: ownProduct.name }).eq("id", OWN_PRODUCT_ID).select("id");
  assert(restored?.length === 1, "com o papel de volta, o produtor volta a alterar o próprio produto");

  if (failures.length) throw new Error(`${failures.length} verificação(ões) de acesso falharam.`);
  console.log("Validação de acesso concluída.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
