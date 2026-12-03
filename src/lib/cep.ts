// Busca de endereço pelo CEP no ViaCEP (serviço público, sem chave). Sem imports com "@/" para rodar em scripts/check-cep.mjs.

export type CepAddress = { street: string; neighborhood: string; city: string; state: string };

export const cepDigits = (value: string) => value.replace(/\D/g, "").slice(0, 8);

// Máscara 00000-000 enquanto o cliente digita
export const formatCep = (value: string) => {
  const digits = cepDigits(value);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
};

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

// null = CEP inexistente. CEPs de cidade pequena vêm sem rua/bairro: esses campos ficam vazios para o cliente preencher.
export function parseViaCep(body: unknown): CepAddress | null {
  if (!body || typeof body !== "object" || "erro" in body) return null;
  const data = body as Record<string, unknown>;
  const state = text(data.uf).toUpperCase();
  const city = text(data.localidade);
  if (!/^[A-Z]{2}$/.test(state) || !city) return null;
  return { street: text(data.logradouro), neighborhood: text(data.bairro), city, state };
}

// Lança erro em falha de rede/tempo esgotado; devolve null se o CEP não existe
export async function lookupCep(cep: string, signal?: AbortSignal): Promise<CepAddress | null> {
  const digits = cepDigits(cep);
  if (digits.length !== 8) return null;
  const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`, {
    signal: signal ?? AbortSignal.timeout(6000),
  });
  if (response.status === 400) return null;
  if (!response.ok) throw new Error(`ViaCEP respondeu ${response.status}`);
  return parseViaCep(await response.json());
}
