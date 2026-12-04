const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export function ownsReviewPhoto(folder: string, path: string): boolean {
  const parts = path.split("/");
  return (
    uuid.test(folder) &&
    parts.length === 2 &&
    parts[0] === folder &&
    /\.(webp|jpe?g)$/.test(parts[1]) &&
    uuid.test(parts[1].slice(0, parts[1].lastIndexOf(".")))
  );
}
