// Envia a fila order_emails pelo Resend. Chamada pelo pg_cron (migration emails_pedido), assinada
// com MELHOR_ENVIO_CRON_SECRET e finalidade "order-emails"; sem sessão de usuário.
import { errorResponse, jsonResponse } from "../_shared/http.ts";
import { validCronSignature } from "../_shared/melhor-envio.ts";
import { buildOrderEmail, type EmailKind } from "../_shared/order-emails.ts";
import { createAdminClient } from "../_shared/supabase.ts";

const FROM = "Gostodumatu <pedidos@mail.gostodumatu.com.br>";
const REPLY_TO = "contato@gostodumatu.com.br";
const MAX_ATTEMPTS = 5;

type QueueRow = { id: string; order_id: string; shipment_id: string | null; kind: EmailKind; attempts: number; created_at: string };
type Admin = ReturnType<typeof createAdminClient>;

class PermanentError extends Error {}

async function loadShipment(admin: Admin, id: string) {
  const { data, error } = await admin.from("shipments")
    .select("producer_id, carrier, tracking_code, producers(name)").eq("id", id).single();
  if (error) throw error;
  return data;
}

async function render(admin: Admin, row: QueueRow) {
  const { data: order, error } = await admin.from("orders")
    .select("order_number, status, total_amount_cents, customer_snapshot").eq("id", row.order_id).single();
  if (error) throw error;
  if (order.status !== "paid") throw new PermanentError("ORDER_NOT_PAID");
  const email = typeof order.customer_snapshot?.email === "string" ? order.customer_snapshot.email.trim() : "";
  if (!email) throw new PermanentError("NO_CUSTOMER_EMAIL");

  // producers vem como objeto (muitos-para-um); a inferência sem tipos gerados diz array
  type Shipment = { producer_id: string; carrier: string | null; tracking_code: string | null; producers: { name: string } | null };
  const shipment = row.shipment_id ? await loadShipment(admin, row.shipment_id) as unknown as Shipment : null;
  let items = admin.from("order_items").select("product_name, quantity, line_total_cents")
    .eq("order_id", row.order_id).order("created_at");
  if (shipment) items = items.eq("producer_id", shipment.producer_id);
  const { data: lines, error: itemsError } = await items;
  if (itemsError) throw itemsError;

  const appUrl = (Deno.env.get("APP_URL") ?? "https://www.gostodumatu.com.br").replace(/\/$/, "");
  const content = buildOrderEmail({
    kind: row.kind,
    orderNumber: order.order_number,
    orderUrl: `${appUrl}/minha-conta/pedidos/${row.order_id}`,
    customerName: typeof order.customer_snapshot?.name === "string" ? order.customer_snapshot.name : null,
    items: lines.map((line) => ({ name: line.product_name, quantity: line.quantity, totalCents: line.line_total_cents })),
    totalCents: row.kind === "order_paid" ? order.total_amount_cents : undefined,
    producerName: shipment?.producers?.name ?? null,
    carrier: shipment?.carrier ?? null,
    trackingCode: shipment?.tracking_code ?? null,
  });
  return { to: email, ...content };
}

async function send(row: QueueRow, message: { to: string; subject: string; html: string; text: string }) {
  if (Deno.env.get("RESEND_MOCK") === "true") {
    console.log(`RESEND_MOCK ${row.kind} pedido ${row.order_id}: ${message.subject}`);
    return;
  }
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new Error("RESEND_API_KEY ausente");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `order-email/${row.id}` },
    body: JSON.stringify({ from: FROM, reply_to: REPLY_TO, to: [message.to], subject: message.subject, html: message.html, text: message.text }),
  });
  if (response.ok) return;
  const detail = `RESEND_${response.status}: ${(await response.text()).slice(0, 300)}`;
  // 4xx (endereço inválido, domínio etc.) não melhora com nova tentativa; 429 e 5xx sim
  if (response.status >= 400 && response.status < 500 && response.status !== 429) throw new PermanentError(detail);
  throw new Error(detail);
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return errorResponse("METHOD_NOT_ALLOWED", "Use POST.", 405);
  const secret = Deno.env.get("MELHOR_ENVIO_CRON_SECRET") ?? "";
  if (!await validCronSignature(secret, request.headers.get("x-cron-timestamp"), request.headers.get("x-cron-signature"), undefined, "order-emails")) {
    return errorResponse("UNAUTHORIZED", "Assinatura do agendamento inválida ou expirada.", 401);
  }
  const admin = createAdminClient();
  const { data: rows, error } = await admin.rpc("claim_order_emails", { batch_size: 20 });
  if (error) return errorResponse("QUEUE_ERROR", "Não foi possível ler a fila de e-mails.", 500);

  const result = { sent: 0, retry: 0, failed: 0 };
  // UPDATE ... RETURNING não garante ordem: "enviado" antes de "entregue" no mesmo lote
  const queue = (rows as QueueRow[]).sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const row of queue) {
    try {
      await send(row, await render(admin, row));
      await admin.from("order_emails").update({ status: "sent", sent_at: new Date().toISOString(), last_error: null }).eq("id", row.id);
      result.sent += 1;
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : String(failure);
      const final = failure instanceof PermanentError || row.attempts >= MAX_ATTEMPTS;
      await admin.from("order_emails").update({ status: final ? "failed" : "pending", last_error: message.slice(0, 500) }).eq("id", row.id);
      console.error(`E-mail ${row.kind} do pedido ${row.order_id} falhou (${final ? "definitivo" : "nova tentativa"}): ${message}`);
      result[final ? "failed" : "retry"] += 1;
    }
  }
  return jsonResponse(result, 200);
});
