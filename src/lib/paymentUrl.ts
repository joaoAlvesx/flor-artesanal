// Usar a mesma lista no sanitizador da Edge Function (_shared/mercado-pago.ts).
const paymentDomains = ["mercadopago.com", "mercadopago.com.br", "mercadolibre.com", "mercadolivre.com.br"];

function httpsDestination(value: unknown): URL | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function paymentPageUrl(value: unknown): string | null {
  const url = httpsDestination(value);
  if (!url) return null;
  return paymentDomains.some(domain => url.hostname === domain || url.hostname.endsWith("." + domain)) ? url.href : null;
}

export function challengeUrl(value: unknown): string | null {
  return httpsDestination(value)?.href ?? null;
}
