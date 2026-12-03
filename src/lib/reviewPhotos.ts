const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export function ownsReviewPhoto(folder: string, path: string): boolean {
  const parts = path.split("/");
  return (
    uuid.test(folder) &&
    parts.length === 2 &&
    parts[0] === folder &&
    parts[1].endsWith(".webp") &&
    uuid.test(parts[1].slice(0, -5))
  );
}
