import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { ownsReviewPhoto } from "../src/lib/reviewPhotos.ts";

const folder = randomUUID();
const file = randomUUID() + ".webp";
assert(ownsReviewPhoto(folder, folder + "/" + file));
for (const path of [
  randomUUID() + "/" + file,
  folder + "/../" + file,
  folder + "/%2f" + file,
  folder + "/" + file + "?x",
]) {
  assert(!ownsReviewPhoto(folder, path));
}
