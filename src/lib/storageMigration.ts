export function readMigratedItem(key: string, legacyKey: string) {
  const current = localStorage.getItem(key);
  if (current !== null) return current;

  const previous = localStorage.getItem(legacyKey);
  if (previous !== null) {
    try {
      localStorage.setItem(key, previous);
      localStorage.removeItem(legacyKey);
    } catch {
      // O valor antigo continua disponível se o navegador bloquear a gravação.
    }
  }
  return previous;
}
