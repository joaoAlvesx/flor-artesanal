// deno test --allow-env supabase/functions/_shared/melhor-envio-renewal.test.ts
import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import {
  cronSignature,
  getMelhorEnvioAccessToken,
  MELHOR_ENVIO_AUTH_ERRORS,
  RENEW_BEFORE_MS,
  storeTokens,
  tokenRenewalDue,
  validCronSignature,
} from "./melhor-envio.ts";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse("2026-12-03T12:00:00Z");
const at = (days: number, base = now) => new Date(base + days * DAY).toISOString();

Deno.test("renovação agendada quando access ou refresh vence em até 7 dias", () => {
  assertEquals(RENEW_BEFORE_MS, 7 * DAY);
  assertEquals(tokenRenewalDue(at(30), at(45), now), false);
  assertEquals(tokenRenewalDue(at(8), at(23), now), false);
  assertEquals(tokenRenewalDue(at(7), at(22), now), true);
  assertEquals(tokenRenewalDue(at(20), at(6), now), true);
  assertEquals(tokenRenewalDue(at(-3), at(12), now), true);
  assertEquals(tokenRenewalDue("data inválida", at(45), now), true);
});

Deno.test("erros de autorização da loja são escondidos do comprador", () => {
  for (const code of ["MELHOR_ENVIO_REAUTH_REQUIRED", "MELHOR_ENVIO_NOT_AUTHORIZED", "MELHOR_ENVIO_TOKEN_ERROR", "MELHOR_ENVIO_REFRESH_BUSY"]) {
    assertEquals(MELHOR_ENVIO_AUTH_ERRORS.has(code), true);
  }
  assertEquals(MELHOR_ENVIO_AUTH_ERRORS.has("INSUFFICIENT_STOCK"), false);
});

Deno.test("assinatura do agendamento: válida só com segredo certo e por 5 minutos", async () => {
  const secret = "s".repeat(40);
  const ts = String(Math.floor(now / 1000));
  const sig = await cronSignature(secret, ts);
  const nowS = Math.floor(now / 1000);
  assertEquals(await validCronSignature(secret, ts, sig, nowS), true);
  assertEquals(await validCronSignature(secret, ts, sig, nowS + 299), true);
  assertEquals(await validCronSignature(secret, ts, sig, nowS + 301), false);
  assertEquals(await validCronSignature("o".repeat(40), ts, sig, nowS), false);
  assertEquals(await validCronSignature(secret, ts, sig.replace(/.$/, (c) => (c === "0" ? "1" : "0")), nowS), false);
  assertEquals(await validCronSignature(secret, null, sig, nowS), false);
  assertEquals(await validCronSignature("curto", ts, await cronSignature("curto", ts), nowS), false);
});

// Admin falso: guarda o que a função grava e simula o claim
function fakeAdmin(initial: Record<string, string>, opts: { claim?: boolean; rotateOnRead?: number } = {}) {
  const state = { tokens: { token_type: "Bearer", scope: null, ...initial } as Record<string, unknown>, stored: [] as Record<string, unknown>[], released: 0, reads: 0 };
  const admin = {
    rpc(name: string, args?: Record<string, unknown>) {
      if (name === "get_melhor_envio_oauth_tokens") {
        state.reads += 1;
        if (opts.rotateOnRead === state.reads) state.tokens = { ...state.tokens, access_token: "novo-de-outro", refresh_token: "refresh-de-outro", access_expires_at: at(30, Date.now()) };
        return Promise.resolve({ data: [state.tokens], error: null });
      }
      if (name === "claim_melhor_envio_token_refresh") return Promise.resolve({ data: opts.claim ?? true, error: null });
      if (name === "release_melhor_envio_token_refresh") { state.released += 1; return Promise.resolve({ data: null, error: null }); }
      if (name === "store_melhor_envio_oauth_tokens") { state.stored.push(args!); return Promise.resolve({ data: null, error: null }); }
      throw new Error(`rpc inesperada ${name}`);
    },
  };
  return { admin: admin as never, state };
}

Deno.test("mesmo refresh token sem prazo novo mantém o vencimento conhecido", async () => {
  const { admin, state } = fakeAdmin({});
  await storeTokens(admin, { access_token: "a2", expires_in: 30 * 24 * 3600 }, null, { refresh_token: "r1", refresh_expires_at: at(22) }, now);
  assertEquals(state.stored[0].refresh_token, "r1");
  assertEquals(state.stored[0].refresh_expires_at, at(22));
  // access limitado a 1 min antes do refresh (restrição refresh > access da tabela)
  assertEquals(state.stored[0].access_expires_at, new Date(Date.parse(at(22)) - 60_000).toISOString());
  // Refresh novo: prazo novo
  await storeTokens(admin, { access_token: "a3", refresh_token: "r2", expires_in: 30 * 24 * 3600 }, null, { refresh_token: "r1", refresh_expires_at: at(22) }, now);
  assertEquals(state.stored[1].refresh_expires_at, at(45));
  // Provedor devolve explicitamente o MESMO refresh sem prazo: também é reaproveitado
  await storeTokens(admin, { access_token: "a4", refresh_token: "r1", expires_in: 30 * 24 * 3600 }, null, { refresh_token: "r1", refresh_expires_at: at(22) }, now);
  assertEquals(state.stored[2].refresh_expires_at, at(22));
});

Deno.test("refresh quase vencendo: access fica entre agora e o refresh (aceito pela tabela)", async () => {
  const { admin, state } = fakeAdmin({});
  const refresh = new Date(now + 30_000).toISOString();
  await storeTokens(admin, { access_token: "a" }, null, { refresh_token: "r1", refresh_expires_at: refresh }, now);
  const access = Date.parse(String(state.stored[0].access_expires_at));
  assertEquals(access > now && access < Date.parse(refresh), true);
  // Menos de 2 s: pede nova autorização em vez de gravar algo inválido
  await assertRejects(
    () => storeTokens(admin, { access_token: "a" }, null, { refresh_token: "r1", refresh_expires_at: new Date(now + 1000).toISOString() }, now),
    Error, "autorize",
  );
});

Deno.test("primeiro login: refresh mais curto que o access não é alongado", async () => {
  const { admin, state } = fakeAdmin({});
  await storeTokens(admin, { access_token: "a", refresh_token: "r", expires_in: 30 * 24 * 3600, refresh_token_expires_in: 10 * 24 * 3600 }, "admin", undefined, now);
  assertEquals(state.stored[0].refresh_expires_at, at(10));
  assertEquals(state.stored[0].access_expires_at, new Date(Date.parse(at(10)) - 60_000).toISOString());
  // Padrão 30/45
  await storeTokens(admin, { access_token: "a", refresh_token: "r" }, "admin", undefined, now);
  assertEquals([state.stored[1].access_expires_at, state.stored[1].refresh_expires_at], [at(30), at(45)]);
});

const env = { SUPABASE_URL: "http://127.0.0.1:54321", MELHOR_ENVIO_CLIENT_ID: "c", MELHOR_ENVIO_CLIENT_SECRET: "s", MELHOR_ENVIO_USER_AGENT: "teste teste@example.com", MELHOR_ENVIO_MOCK: "false", MELHOR_ENVIO_ENV: "sandbox" };
async function withEnvAndFetch(fn: (calls: string[]) => Promise<void>) {
  const before = Object.fromEntries(Object.keys(env).map((k) => [k, Deno.env.get(k)]));
  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  Object.entries(env).forEach(([k, v]) => Deno.env.set(k, v));
  globalThis.fetch = (async (url: string | URL | Request) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ access_token: "renovado", refresh_token: "r-novo", expires_in: 2592000 }), { status: 200 });
  }) as typeof fetch;
  try { await fn(calls); } finally {
    globalThis.fetch = realFetch;
    Object.entries(before).forEach(([k, v]) => (v === undefined ? Deno.env.delete(k) : Deno.env.set(k, v)));
  }
}

Deno.test("após o claim, renovação feita por outra chamada é reaproveitada (não gasta o refresh antigo)", async () => {
  await withEnvAndFetch(async (calls) => {
    // 1ª leitura: antigo; 2ª leitura (após o claim): outra chamada já rotacionou
    const { admin, state } = fakeAdmin({ access_token: "antigo", refresh_token: "r-antigo", access_expires_at: at(5, Date.now()), refresh_expires_at: at(20, Date.now()) }, { rotateOnRead: 2 });
    assertEquals(await getMelhorEnvioAccessToken(admin, true), "novo-de-outro");
    assertEquals(calls.length, 0);
    assertEquals(state.released, 1);
  });
});

Deno.test("após o claim, access já renovado por outra chamada (mesmo refresh) é reaproveitado", async () => {
  await withEnvAndFetch(async (calls) => {
    const { admin, state } = fakeAdmin({ access_token: "antigo", refresh_token: "r-antigo", access_expires_at: at(5, Date.now()), refresh_expires_at: at(20, Date.now()) });
    let reads = 0;
    const original = (admin as { rpc: (n: string, a?: Record<string, unknown>) => Promise<unknown> }).rpc;
    (admin as { rpc: unknown }).rpc = (name: string, args?: Record<string, unknown>) => {
      if (name === "get_melhor_envio_oauth_tokens" && ++reads === 2) state.tokens = { ...state.tokens, access_token: "access-de-outro", access_expires_at: at(30, Date.now()) };
      return original(name, args);
    };
    assertEquals(await getMelhorEnvioAccessToken(admin, true), "access-de-outro");
    assertEquals(calls.length, 0);
  });
});

Deno.test("renovação normal usa o refresh atual e grava o novo", async () => {
  await withEnvAndFetch(async (calls) => {
    const { admin, state } = fakeAdmin({ access_token: "antigo", refresh_token: "r-antigo", access_expires_at: at(5, Date.now()), refresh_expires_at: at(20, Date.now()) });
    assertEquals(await getMelhorEnvioAccessToken(admin, true), "renovado");
    assertEquals(calls.length, 1);
    assertEquals(state.stored[0].refresh_token, "r-novo");
  });
});

Deno.test("quem perde o claim não aceita o token antigo como renovado", async () => {
  await withEnvAndFetch(async () => {
    const { admin } = fakeAdmin({ access_token: "antigo", refresh_token: "r-antigo", access_expires_at: at(5, Date.now()), refresh_expires_at: at(20, Date.now()) }, { claim: false });
    await assertRejects(() => getMelhorEnvioAccessToken(admin, true), Error, "renovando");
  });
});
