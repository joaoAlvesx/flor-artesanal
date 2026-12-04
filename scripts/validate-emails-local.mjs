// E-mails de pedido: o que entra na fila (pago, enviado, entregue, sem duplicar), a assinatura da
// Edge Function order-emails e o envio (RESEND_MOCK=true no functions serve local).
// Uso: MELHOR_ENVIO_CRON_SECRET=<o do env do functions serve> npm run validate:emails
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const projectId = readFileSync("supabase/config.toml", "utf8").match(/^project_id = "(.+)"/m)[1];
const sql = (query) => execFileSync("docker", ["exec", `supabase_db_${projectId}`, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-tAc", query], { encoding: "utf8" }).trim();
const secret = process.env.MELHOR_ENVIO_CRON_SECRET;
assert.ok(secret, "Informe MELHOR_ENVIO_CRON_SECRET (o mesmo do functions serve local).");
const url = "http://127.0.0.1:54321/functions/v1/order-emails";

const base = sql("select o.id from public.orders o join public.shipments s on s.order_id = o.id where o.status = 'paid' and s.status <> 'cancelled' and s.shipped_at is null and s.delivered_at is null limit 1");
assert.ok(base, "Precisa de um pedido pago local com remessa ainda não enviada.");
const shipment = sql(`select id from public.shipments where order_id = '${base}' and shipped_at is null limit 1`);
const queue = (order) => sql(`select string_agg(kind || ':' || status, ',' order by kind) from public.order_emails where order_id = '${order}'`) || null;
let noEmail;

try {
  sql(`delete from public.order_emails where order_id = '${base}'`);

  // Pedido que vira pago entra na fila; o cliente sem e-mail falha de vez, sem nova tentativa
  noEmail = sql(`insert into public.orders (customer_id, status, subtotal_amount_cents, shipping_amount_cents, total_amount_cents, customer_snapshot, shipping_address_snapshot, idempotency_key)
    select customer_id, 'awaiting_payment', 100, 0, 100, customer_snapshot - 'email', shipping_address_snapshot, 'validate-emails-' || gen_random_uuid()
    from public.orders where id = '${base}' returning id`).split("\n")[0];
  assert.equal(queue(noEmail), null);
  sql(`update public.orders set status = 'paid', paid_at = now() where id = '${noEmail}'`);
  assert.equal(queue(noEmail), "order_paid:pending");

  // Enviado e depois entregue; repetir a data não duplica
  sql(`update public.shipments set shipped_at = now() where id = '${shipment}'`);
  sql(`update public.shipments set shipped_at = now() where id = '${shipment}'`);
  assert.equal(queue(base), "shipment_shipped:pending");
  sql(`update public.shipments set delivered_at = now() where id = '${shipment}'`);
  assert.equal(queue(base), "shipment_shipped:pending,shipment_delivered:pending");

  // Sem assinatura, ou com a assinatura de outra tarefa (renovação do Melhor Envio), não envia nada
  const sign = (purpose) => {
    const ts = String(Math.floor(Date.now() / 1000));
    return { "x-cron-timestamp": ts, "x-cron-signature": createHmac("sha256", secret).update(`${ts}:${purpose}`).digest("hex") };
  };
  assert.equal((await fetch(url, { method: "POST" })).status, 401);
  assert.equal((await fetch(url, { method: "POST", headers: sign("scheduled-refresh") })).status, 401);
  assert.equal(queue(base), "shipment_shipped:pending,shipment_delivered:pending");

  const response = await fetch(url, { method: "POST", headers: sign("order-emails") });
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  assert.equal(queue(base), "shipment_shipped:sent,shipment_delivered:sent");
  assert.equal(queue(noEmail), "order_paid:failed");
  assert.equal(sql(`select last_error from public.order_emails where order_id = '${noEmail}'`), "NO_CUSTOMER_EMAIL");

  // O que já saiu não sai de novo
  const again = await (await fetch(url, { method: "POST", headers: sign("order-emails") })).json();
  assert.deepEqual(again, { sent: 0, retry: 0, failed: 0 });

  // Usuários comuns não leem a fila
  assert.equal(sql("select has_table_privilege('authenticated', 'public.order_emails', 'select')"), "f");
  console.log("✓ Fila de pago/enviado/entregue sem duplicar; assinatura própria; enviados não repetem; sem e-mail falha de vez.");
} finally {
  if (noEmail) sql(`delete from public.orders where id = '${noEmail}'`);
  sql(`delete from public.order_emails where order_id = '${base}'`);
  sql(`alter table public.shipments disable trigger keep_shipment_progress;
    update public.shipments set shipped_at = null, delivered_at = null where id = '${shipment}';
    alter table public.shipments enable trigger keep_shipment_progress;`);
}
