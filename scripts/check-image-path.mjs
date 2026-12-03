import assert from "node:assert/strict";
import { ownedImagePath } from "../src/lib/imagePath.ts";

const B = "https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/catalog-images";
const P = "10000000-0000-4000-8000-000000000001";
const O = "10000000-0000-4000-8000-000000000002";
const PROD = "20000000-0000-4000-8000-000000000001";

// Produtor: só a própria pasta
assert.equal(ownedImagePath(`${B}/producers/${P}/a.webp`, { producerId: P }), `producers/${P}/a.webp`);
assert.equal(ownedImagePath(`${B}/producers/${P}/a.webp?v=1`, { producerId: P }), `producers/${P}/a.webp`);
assert.equal(ownedImagePath(`${B}/producers/${O}/a.webp`, { producerId: P }), null);
assert.equal(ownedImagePath(`${B}/producers/${P}/../${O}/a.webp`, { producerId: P }), null);
assert.equal(ownedImagePath(`${B}/producers/${P}%2F..%2F${O}/a.webp`, { producerId: P }), null);
assert.equal(ownedImagePath(`${B}/producers/${P}/sub/a.webp`, { producerId: P }), null);
assert.equal(ownedImagePath(`${B}/products/admin/${PROD}/a.webp`, { producerId: P }), null);
assert.equal(ownedImagePath(`${B}/producers/${P}/a%ZZ.webp`, { producerId: P }), null);
assert.equal(ownedImagePath("/placeholder.svg", { producerId: P }), null);
assert.equal(ownedImagePath(`${B}/producers/x/a.webp`, { producerId: "x" }), null);
// Produto: products/<dono>/<produto>/<arquivo>
assert.equal(ownedImagePath(`${B}/products/admin/${PROD}/a.webp`, { productId: PROD }), `products/admin/${PROD}/a.webp`);
assert.equal(ownedImagePath(`${B}/products/${P}/${PROD}/a.webp`, { productId: PROD }), `products/${P}/${PROD}/a.webp`);
assert.equal(ownedImagePath(`${B}/products/${P}/${O}/a.webp`, { productId: PROD }), null);
assert.equal(ownedImagePath(`${B}/producers/${P}/a.webp`, { productId: PROD }), null);
console.log("OK: limpeza de imagens só apaga arquivos da pasta do dono.");
