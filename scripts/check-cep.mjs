import assert from "node:assert/strict";
import { cepDigits, formatCep, parseViaCep } from "../src/lib/cep.ts";

assert.equal(cepDigits("79.290-000 "), "79290000");
assert.equal(cepDigits("792900001234"), "79290000");
assert.equal(formatCep("79290"), "79290");
assert.equal(formatCep("792900"), "79290-0");
assert.equal(formatCep("79290000"), "79290-000");

assert.deepEqual(
  parseViaCep({ cep: "79240-000", logradouro: "Rua X ", bairro: "Centro", localidade: "Jardim", uf: "ms" }),
  { street: "Rua X", neighborhood: "Centro", city: "Jardim", state: "MS" },
);
// CEP geral de cidade: sem rua e bairro
assert.deepEqual(
  parseViaCep({ logradouro: "", bairro: "", localidade: "Jardim", uf: "MS" }),
  { street: "", neighborhood: "", city: "Jardim", state: "MS" },
);
assert.equal(parseViaCep({ erro: true }), null);
assert.equal(parseViaCep({ erro: "true" }), null);
assert.equal(parseViaCep(null), null);
assert.equal(parseViaCep({ localidade: "Jardim", uf: "MSX" }), null);
assert.equal(parseViaCep({ localidade: "", uf: "MS" }), null);
assert.equal(parseViaCep({ localidade: 123, uf: "MS" }), null);
console.log("OK: CEP (máscara e leitura da resposta do ViaCEP).");
