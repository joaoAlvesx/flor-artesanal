import { assertEquals } from "jsr:@std/assert@1";
import { MELHOR_ENVIO_AUTH_ERRORS, RENEW_BEFORE_MS, tokenRenewalDue } from "./melhor-envio.ts";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse("2026-12-03T12:00:00Z");
const at = (days: number) => new Date(now + days * DAY).toISOString();

Deno.test("renovação agendada só quando faltam 7 dias ou menos", () => {
  assertEquals(RENEW_BEFORE_MS, 7 * DAY);
  assertEquals(tokenRenewalDue(at(30), now), false);
  assertEquals(tokenRenewalDue(at(8), now), false);
  assertEquals(tokenRenewalDue(at(7), now), true);
  assertEquals(tokenRenewalDue(at(-3), now), true);
  assertEquals(tokenRenewalDue("data inválida", now), true);
});

Deno.test("erros de autorização da loja são escondidos do comprador", () => {
  assertEquals(MELHOR_ENVIO_AUTH_ERRORS.has("MELHOR_ENVIO_REAUTH_REQUIRED"), true);
  assertEquals(MELHOR_ENVIO_AUTH_ERRORS.has("MELHOR_ENVIO_NOT_AUTHORIZED"), true);
  assertEquals(MELHOR_ENVIO_AUTH_ERRORS.has("INSUFFICIENT_STOCK"), false);
});
