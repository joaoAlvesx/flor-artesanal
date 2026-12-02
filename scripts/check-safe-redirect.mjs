import assert from "node:assert/strict";
import { internalPath } from "../src/lib/safeRedirect.ts";

const origin = "https://loja.example";
const fallback = "/entrar";
for (const path of ["/minha-conta", "/produtor/x?y=1#z", "/%5Cevil.com"]) {
  const result = internalPath(path, origin, fallback);
  assert.equal(result, path);
  assert.equal(new URL(result, origin).origin, origin);
}
for (const path of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "\\\\evil.com", "/\t/evil.com", "/a/..//evil.com"]) {
  assert.equal(internalPath(path, origin, fallback), fallback);
}
console.log("OK: redirecionamentos internos e fallback.");
