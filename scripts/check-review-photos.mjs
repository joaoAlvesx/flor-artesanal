import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { ownsReviewPhoto } from "../src/lib/reviewPhotos.ts";

const folder = randomUUID();
const file = randomUUID() + ".webp";
for (const ext of ["webp", "jpg", "jpeg"]) {
  assert(ownsReviewPhoto(folder, folder + "/" + randomUUID() + "." + ext));
}
for (const path of [
  randomUUID() + "/" + file,
  folder + "/" + randomUUID() + ".png",
  folder + "/../" + file,
  folder + "/%2f" + file,
  folder + "/" + file + "?x",
]) {
  assert(!ownsReviewPhoto(folder, path));
}
