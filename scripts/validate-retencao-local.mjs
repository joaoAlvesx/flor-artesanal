// Valida o PC-14 (minimização e retenção de dados pessoais). Rode depois de npm run local:setup.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const PASSWORD = "TesteLocal123!";
const OWN_PRODUCER_ID = "10000000-0000-4000-8000-000000000001";
const DAY = 24 * 60 * 60 * 1000;
const failures = [];

// Não para no primeiro erro: cada regra aparece como ✓ ou ✗.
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
  if (!status.API_URL?.startsWith("http://127.0.0.1:")) throw new Error("validação limitada ao Supabase local");
  return status;
}

// cron.job não aparece pelo PostgREST: consulta direta no container do banco local.
function sql(query) {
  const projectId = readFileSync("supabase/config.toml", "utf8").match(/^project_id\s*=\s*"([^"]+)"/m)[1];
  return execFileSync("docker", ["exec", `supabase_db_${projectId}`, "psql", "-U", "postgres", "-tAc", query], {
    encoding: "utf8",
  }).trim();
}

const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const ahead = (days) => new Date(Date.now() + days * DAY).toISOString();

const fullAddress = {
  recipient_name: "Destinatário Retenção",
  recipient_phone: "67911112222",
  postal_code: "79240000",
  street: "Rua da Retenção",
  number: "90",
  complement: "Casa",
  neighborhood: "Centro",
  city: "Jardim",
  state: "MS",
};

async function main() {
  const status = localStatus();
  const publicKey = status.PUBLISHABLE_KEY || status.ANON_KEY;
  const serviceKey = status.SECRET_KEY || status.SERVICE_ROLE_KEY;
  const service = createClient(status.API_URL, serviceKey, { auth: { persistSession: false } });
  const producer = createClient(status.API_URL, publicKey, { auth: { persistSession: false } });
  const customer = createClient(status.API_URL, publicKey, { auth: { persistSession: false } });
  await producer.auth.signInWithPassword({ email: "produtor@local.test", password: PASSWORD });
  const { data: customerAuth, error: customerError } = await customer.auth.signInWithPassword({ email: "cliente@local.test", password: PASSWORD });
  if (customerError) throw customerError;
  const customerId = customerAuth.user.id;

  // Pedidos de teste: status e datas de pagamento/entrega montam cada caso da regra dos 90 dias.
  const cases = {
    paidOld: { status: "paid", paid_at: ago(200) },
    paidRecent: { status: "paid", paid_at: ago(0) },
    paidDelivered: { status: "paid", paid_at: ago(55), delivered_at: ago(50) },
    awaiting: { status: "awaiting_payment", inventory_expires_at: ahead(1) },
    refunded: { status: "refunded", paid_at: ago(1) },
    expired: { status: "expired" },
  };
  const ids = Object.fromEntries(Object.keys(cases).map((name) => [name, randomUUID()]));
  const quoteIds = { old: randomUUID(), recent: randomUUID() };
  const webhookIds = { old: `retencao-old-${randomUUID()}`, recent: `retencao-recent-${randomUUID()}` };

  try {
    for (const [name, config] of Object.entries(cases)) {
      const { error: orderError } = await service.from("orders").insert({
        id: ids[name],
        customer_id: customerId,
        status: config.status,
        paid_at: config.paid_at ?? null,
        inventory_expires_at: config.inventory_expires_at ?? null,
        subtotal_amount_cents: 2500,
        shipping_amount_cents: 1000,
        total_amount_cents: 3500,
        customer_snapshot: { name: "Cliente Retenção", email: "cliente@local.test", phone: "67977777777", tax_id: "98765432100" },
        shipping_address_snapshot: fullAddress,
        idempotency_key: `retencao-${ids[name]}`,
      });
      if (orderError) throw orderError;
      const { error: shipmentError } = await service.from("shipments").insert({
        order_id: ids[name],
        producer_id: OWN_PRODUCER_ID,
        status: "label_created",
        origin_address_snapshot: { city: "Jardim", state: "MS" },
        destination_address_snapshot: fullAddress,
        provider_metadata: {
          cart: { id: "me-cart", to: { name: fullAddress.recipient_name, address: fullAddress.street } },
          purchase: { purchase: { id: "me-purchase" }, orders: [{ to: { phone: fullAddress.recipient_phone } }] },
          generated_at: ago(1),
        },
        label_url: "https://melhorenvio.example/etiqueta-publica.pdf",
        delivered_at: config.delivered_at ?? null,
      });
      if (shipmentError) throw shipmentError;
    }

    // 1. Produtor só lê a remessa de pedido pago.
    const { data: visible } = await producer
      .from("shipments")
      .select("order_id, destination_address_snapshot")
      .in("order_id", Object.values(ids));
    const visibleOrders = new Set((visible ?? []).map((row) => row.order_id));
    assert(visibleOrders.has(ids.paidRecent) && visibleOrders.has(ids.paidOld), "produtor lê o endereço de pedido pago");
    assert(
      !visibleOrders.has(ids.awaiting) && !visibleOrders.has(ids.refunded) && !visibleOrders.has(ids.expired),
      "produtor não lê o endereço de pedido awaiting_payment, refunded ou expired",
    );

    // 2. Retenção de endereço e telefone, simulando a passagem do tempo com as_of.
    const { data: firstRun, error: firstRunError } = await service.rpc("anonymize_expired_delivery_data", { as_of: ahead(60) });
    const { data: afterFirst } = await service.from("orders").select("id, address_anonymized_at").in("id", Object.values(ids));
    const anonymizedFirst = new Set((afterFirst ?? []).filter((row) => row.address_anonymized_at).map((row) => row.id));
    assert(
      !firstRunError && anonymizedFirst.has(ids.paidOld) && anonymizedFirst.has(ids.paidDelivered),
      "pedido pago é anonimizado 90 dias após a entrega (ou entrega presumida 45 dias após o pagamento sem entrega registrada)",
    );
    assert(
      !anonymizedFirst.has(ids.paidRecent) && !anonymizedFirst.has(ids.refunded) && !anonymizedFirst.has(ids.expired),
      "pedidos dentro do prazo mantêm o endereço",
    );

    const { error: secondRunError } = await service.rpc("anonymize_expired_delivery_data", { as_of: ahead(100) });
    const { data: orders } = await service.from("orders").select("*").in("id", Object.values(ids));
    const byId = Object.fromEntries((orders ?? []).map((row) => [row.id, row]));
    assert(
      !secondRunError && byId[ids.refunded]?.address_anonymized_at && byId[ids.expired]?.address_anonymized_at,
      "pedido refunded ou expired é anonimizado 90 dias após a última mudança de status",
    );
    assert(
      !byId[ids.paidRecent]?.address_anonymized_at && !byId[ids.awaiting]?.address_anonymized_at,
      "pedido pago recente e pedido aguardando pagamento ficam intactos",
    );

    const old = byId[ids.paidOld] ?? {};
    assert(
      JSON.stringify(old.shipping_address_snapshot) === JSON.stringify({ city: "Jardim", state: "MS" })
        && old.customer_snapshot?.phone === undefined,
      "pedido anonimizado guarda só cidade/UF e perde o telefone",
    );
    assert(
      old.customer_snapshot?.name === "Cliente Retenção" && old.customer_snapshot?.tax_id === "98765432100"
        && old.customer_snapshot?.email === "cliente@local.test" && old.total_amount_cents === 3500,
      "nome, CPF/CNPJ, e-mail e valores do pedido são preservados",
    );
    const { data: oldShipment } = await service.from("shipments").select("*").eq("order_id", ids.paidOld).single();
    assert(
      JSON.stringify(oldShipment?.destination_address_snapshot) === JSON.stringify({ city: "Jardim", state: "MS" })
        && !JSON.stringify(oldShipment?.provider_metadata).includes(fullAddress.street)
        && !JSON.stringify(oldShipment?.provider_metadata).includes(fullAddress.recipient_phone)
        && Boolean(oldShipment?.provider_metadata?.purchase) && Boolean(oldShipment?.provider_metadata?.generated_at)
        && oldShipment?.label_url === null,
      "remessa anonimizada perde endereço, resposta do Melhor Envio e link da etiqueta, mantendo as marcas do worker",
    );
    const { data: recentShipment } = await service.from("shipments").select("destination_address_snapshot").eq("order_id", ids.paidRecent).single();
    assert(recentShipment?.destination_address_snapshot?.street === fullAddress.street, "remessa de pedido recente mantém o endereço");

    const { data: rerun } = await service.rpc("anonymize_expired_delivery_data", { as_of: ahead(100) });
    assert(rerun === 0, "anonimização não reprocessa pedidos já marcados");

    const { error: customerRpcError } = await customer.rpc("anonymize_expired_delivery_data", {});
    assert(Boolean(customerRpcError), "cliente não executa a função de retenção");

    // 3. Cotações e notificações de pagamento: 90 dias.
    const quote = (id, createdDaysAgo) => ({
      id,
      customer_id: customerId,
      destination_postal_code: "79240000",
      cart_fingerprint: "f".repeat(64),
      cart_snapshot: [],
      quotes_snapshot: [],
      created_at: ago(createdDaysAgo),
      expires_at: new Date(Date.now() - createdDaysAgo * DAY + 30 * 60 * 1000).toISOString(),
    });
    const { error: quoteError } = await service.from("shipping_quote_sessions").insert([quote(quoteIds.old, 100), quote(quoteIds.recent, 0)]);
    if (quoteError) throw quoteError;
    await service.rpc("delete_expired_shipping_quotes");
    const { data: quotesLeft } = await service.from("shipping_quote_sessions").select("id").in("id", Object.values(quoteIds));
    assert(
      quotesLeft?.length === 1 && quotesLeft[0].id === quoteIds.recent,
      "cotação de frete antiga é apagada e a recente fica",
    );

    const webhook = (id, daysAgo) => ({
      provider: "mercado_pago",
      external_event_id: id,
      event_type: "order",
      status: "processed",
      signature_valid: true,
      payload: {},
      received_at: ago(daysAgo),
    });
    const { error: webhookError } = await service.from("webhook_events").insert([webhook(webhookIds.old, 91), webhook(webhookIds.recent, 1)]);
    if (webhookError) throw webhookError;
    const { error: purgeError } = await service.rpc("delete_old_webhook_events");
    const { data: webhooksLeft } = await service.from("webhook_events").select("external_event_id").in("external_event_id", Object.values(webhookIds));
    assert(
      !purgeError && webhooksLeft?.length === 1 && webhooksLeft[0].external_event_id === webhookIds.recent,
      "notificação de pagamento com mais de 90 dias é apagada e a recente fica",
    );

    // 4. Agendamento.
    const jobs = sql(
      "select string_agg(jobname, ',' order by jobname) from cron.job where jobname in "
        + "('anonymize-delivery-data', 'delete-expired-shipping-quotes', 'delete-old-webhook-events')",
    );
    assert(
      jobs === "anonymize-delivery-data,delete-expired-shipping-quotes,delete-old-webhook-events",
      `jobs de retenção agendados no pg_cron (${jobs || "nenhum"})`,
    );
  } finally {
    await service.from("orders").delete().in("id", Object.values(ids));
    await service.from("shipping_quote_sessions").delete().in("id", Object.values(quoteIds));
    await service.from("webhook_events").delete().in("external_event_id", Object.values(webhookIds));
  }

  if (failures.length) throw new Error(`${failures.length} verificação(ões) de retenção falharam.`);
  console.log("Validação de retenção concluída.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
