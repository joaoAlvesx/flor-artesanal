import assert from "node:assert/strict";
import { cepDigits, formatCep, lookupCep, mergeCepAddress, parseViaCep } from "../src/lib/cep.ts";

// Máscara e dígitos
assert.equal(cepDigits("79.290-000 "), "79290000");
assert.equal(cepDigits("792900001234"), "79290000");
assert.equal(formatCep("79290"), "79290");
assert.equal(formatCep("792900"), "79290-0");
assert.equal(formatCep("79290000"), "79290-000");

// Leitura da resposta
assert.deepEqual(
  parseViaCep({ logradouro: "Rua X ", bairro: "Centro", localidade: "Jardim", uf: "ms" }),
  { street: "Rua X", neighborhood: "Centro", city: "Jardim", state: "MS" },
);
assert.deepEqual(
  parseViaCep({ logradouro: "", bairro: "", localidade: "Jardim", uf: "MS" }),
  { street: "", neighborhood: "", city: "Jardim", state: "MS" },
);
assert.equal(parseViaCep({ erro: true }), null);
assert.equal(parseViaCep({ erro: "true" }), null);
// Formato inesperado é falha, não "CEP não encontrado"
for (const bad of [null, "x", {}, { localidade: "Jardim", uf: "XX" }, { localidade: "", uf: "MS" }, { localidade: 123, uf: "MS" }]) {
  assert.throws(() => parseViaCep(bad), /inválida/);
}

// Mescla no formulário
const none = new Set();
const old = { street: "Rua Antiga", neighborhood: "Vila", city: "Campo Grande", state: "MS" };
const full = { street: "Rua Nova", neighborhood: "Centro", city: "Jardim", state: "MS" };
const generic = { street: "", neighborhood: "", city: "Bonito", state: "MS" };
// Editando endereço salvo e trocando o CEP: tudo vem do CEP novo
assert.deepEqual(mergeCepAddress(old, full, none, {}), full);
// Endereço salvo de outra cidade + CEP geral: rua/bairro antigos não ficam com a cidade nova
assert.deepEqual(mergeCepAddress(old, generic, none, {}), { street: "", neighborhood: "", city: "Bonito", state: "MS" });
// CEP geral da mesma cidade não apaga rua/bairro que já estavam no formulário...
assert.deepEqual(mergeCepAddress({ ...old, city: "bonito " }, generic, none, {}), { ...old, city: "Bonito" });
// ...nem quando só muda o acento
assert.deepEqual(
  mergeCepAddress({ ...old, city: "Sao Paulo", state: "SP" }, { ...generic, city: "São Paulo", state: "SP" }, none, {}),
  { ...old, city: "São Paulo", state: "SP" },
);
// ...mas limpa rua/bairro que a busca anterior preencheu (não mistura dois CEPs)
assert.deepEqual(mergeCepAddress(full, generic, none, full), { street: "", neighborhood: "", city: "Bonito", state: "MS" });
// Campo editado à mão durante a busca nunca é sobrescrito nem limpo
assert.deepEqual(mergeCepAddress({ ...old, street: "Minha rua" }, full, new Set(["street"]), {}), { ...full, street: "Minha rua" });
assert.deepEqual(mergeCepAddress({ ...old, street: "Minha rua" }, generic, new Set(["street"]), {}), { street: "Minha rua", neighborhood: "", city: "Bonito", state: "MS" });

// lookupCep com fetch simulado
const realFetch = globalThis.fetch;
const calls = [];
const fakeFetch = (status, body) => async (url) => { calls.push(url); return new Response(JSON.stringify(body), { status }); };
try {
  globalThis.fetch = fakeFetch(200, { logradouro: "Rua X", bairro: "B", localidade: "Jardim", uf: "MS" });
  assert.equal((await lookupCep("79240-000")).city, "Jardim");
  assert.equal(calls.at(-1), "https://viacep.com.br/ws/79240000/json/");
  assert.equal(await lookupCep("7924"), null); // incompleto: não consulta
  assert.equal(calls.length, 1);
  globalThis.fetch = fakeFetch(200, { erro: true });
  assert.equal(await lookupCep("00000000"), null);
  globalThis.fetch = fakeFetch(400, {});
  assert.equal(await lookupCep("00000000"), null);
  globalThis.fetch = fakeFetch(500, {});
  await assert.rejects(lookupCep("79240000"));
  globalThis.fetch = fakeFetch(200, {});
  await assert.rejects(lookupCep("79240000"));
} finally {
  globalThis.fetch = realFetch;
}
console.log("OK: CEP (máscara, leitura, mescla no formulário e busca simulada).");
