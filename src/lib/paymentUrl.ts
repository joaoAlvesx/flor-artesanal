// Usar a mesma lista no sanitizador da Edge Function (_shared/mercado-pago.ts).
const paymentDomains = ["mercadopago.com", "mercadopago.com.br", "mercadolibre.com", "mercadolivre.com.br"];

export function paymentUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const trusted = paymentDomains.some(domain => url.hostname === domain || url.hostname.endsWith("." + domain));
    return url.protocol === "https:" && trusted && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
