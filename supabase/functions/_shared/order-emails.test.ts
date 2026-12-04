import { assert, assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { buildOrderEmail, escapeHtml, greeting } from "./order-emails.ts";

const base = {
  orderNumber: 42,
  orderUrl: "https://www.gostodumatu.com.br/minha-conta/pedidos/abc",
  customerName: "Maria da Silva",
  items: [{ name: "Mel <silvestre>", quantity: 2, totalCents: 5000 }],
};

Deno.test("escapa HTML de nomes vindos do banco", () => {
  assertEquals(escapeHtml(`<b>"a"&'b'</b>`), "&lt;b&gt;&quot;a&quot;&amp;&#39;b&#39;&lt;/b&gt;");
  const email = buildOrderEmail({ ...base, kind: "order_paid", totalCents: 5000 });
  assertStringIncludes(email.html, "Mel &lt;silvestre&gt;");
  assert(!email.html.includes("<silvestre>"));
  assertStringIncludes(email.text, "2 × Mel <silvestre>");
});

Deno.test("saudação só com o primeiro nome", () => {
  assertEquals(greeting("Maria da Silva"), "Olá, Maria!");
  assertEquals(greeting("  "), "Olá!");
  assertEquals(greeting(null), "Olá!");
});

Deno.test("pagamento confirmado traz total e link", () => {
  const email = buildOrderEmail({ ...base, kind: "order_paid", totalCents: 5990 });
  assertEquals(email.subject, "Pedido #42 confirmado - Gostodumatu");
  assertStringIncludes(email.text, "Total: R$ 59,90");
  assertStringIncludes(email.text, base.orderUrl);
  assertStringIncludes(email.html, `href="${base.orderUrl}"`);
});

Deno.test("enviado traz produtor e rastreio quando houver", () => {
  const withCode = buildOrderEmail({ ...base, kind: "shipment_shipped", producerName: "Sítio Boa Vista", carrier: "Correios", trackingCode: "AA123BR" });
  assertStringIncludes(withCode.text, "(Sítio Boa Vista)");
  assertStringIncludes(withCode.text, "Código de rastreio (Correios): AA123BR");
  const without = buildOrderEmail({ ...base, kind: "shipment_shipped" });
  assert(!without.text.includes("rastreio"));
});

Deno.test("entregue convida a avaliar", () => {
  const email = buildOrderEmail({ ...base, kind: "shipment_delivered" });
  assertEquals(email.subject, "Pedido #42 entregue - conte o que achou");
  assertStringIncludes(email.html, "Avaliar produtos");
});
