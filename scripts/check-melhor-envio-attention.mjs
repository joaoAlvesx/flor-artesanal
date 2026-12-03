import assert from "node:assert/strict";
import { melhorEnvioAttention } from "../src/lib/melhorEnvioAttention.ts";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse("2026-12-03T12:00:00Z");
const conn = (accessDays, refreshDays) => ({
  mock: false,
  connection: { access_expires_at: new Date(now + accessDays * DAY).toISOString(), refresh_expires_at: new Date(now + refreshDays * DAY).toISOString() },
});

assert.equal(melhorEnvioAttention(null, now), null);
assert.equal(melhorEnvioAttention({ mock: true, connection: null }, now), null);
assert.equal(melhorEnvioAttention({ mock: false, connection: null }, now).severity, "error");
// Recém-renovado: 30/45 dias
assert.equal(melhorEnvioAttention(conn(30, 45), now), null);
// Janela normal da renovação diária (7 dias): ainda sem alerta
assert.equal(melhorEnvioAttention(conn(7, 22), now), null);
// Renovação não rodou: access com 3 dias
assert.equal(melhorEnvioAttention(conn(3, 18), now).severity, "warning");
// Access vencido, refresh ainda vale 12 dias: alerta, frete ainda funciona
assert.match(melhorEnvioAttention(conn(-2, 12), now).title, /12 dias/);
// Refresh perto do fim
assert.match(melhorEnvioAttention(conn(-10, 0.5), now).title, /1 dia$/);
// Refresh vencido: erro (o caso que parou o checkout)
assert.equal(melhorEnvioAttention(conn(-20, -5), now).severity, "error");
assert.equal(melhorEnvioAttention(conn(-20, 0), now).severity, "error");
// Data inválida conta como vencida
assert.equal(melhorEnvioAttention({ mock: false, connection: { access_expires_at: "x", refresh_expires_at: "x" } }, now).severity, "error");
console.log("OK: alerta de autorização do Melhor Envio.");
