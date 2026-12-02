import assert from "node:assert/strict";
import { BRAZILIAN_UFS, isValidCpf, isValidCnpj, isValidTaxId, isValidPhone } from "../src/lib/validation.ts";
assert(isValidCpf("123.456.789-09"));
assert(isValidCnpj("12.345.678/0001-95"));
for (const bad of ["", "00000000000", "11111111111111", "12345678908", "12345678000196", "abc12345678909"]) assert(!isValidTaxId(bad));
for (const good of ["(67) 99999-1234", "1134567890"]) assert(isValidPhone(good));
for (const bad of ["1034567890", "0134567890", "67999", "679999912345"]) assert(!isValidPhone(bad));
assert.equal(new Set(BRAZILIAN_UFS).size, 27);
console.log("✓ CPF, CNPJ, telefone e UFs");
