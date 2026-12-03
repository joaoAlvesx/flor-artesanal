// Busca de endereço pelo CEP no ViaCEP (serviço público, sem chave).
// Sem imports com "@/" para rodar em scripts/check-cep.mjs.
import { BRAZILIAN_UFS } from "./validation.ts";

export type CepAddress = { street: string; neighborhood: string; city: string; state: string };
export type CepField = keyof CepAddress;
export const CEP_FIELDS: CepField[] = ["street", "neighborhood", "city", "state"];

export const cepDigits = (value: string) => value.replace(/\D/g, "").slice(0, 8);

// Máscara 00000-000 enquanto o cliente digita
export const formatCep = (value: string) => {
  const digits = cepDigits(value);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
};

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

// null = o ViaCEP disse que o CEP não existe. Resposta fora do formato lança erro (tratada como falha, não como "não encontrado").
// CEPs de cidade pequena vêm sem rua/bairro: esses campos vêm vazios.
export function parseViaCep(body: unknown): CepAddress | null {
  if (!body || typeof body !== "object") throw new Error("Resposta inválida do ViaCEP");
  const data = body as Record<string, unknown>;
  if (data.erro === true || data.erro === "true") return null;
  const state = text(data.uf).toUpperCase();
  const city = text(data.localidade);
  if (!BRAZILIAN_UFS.includes(state) || !city) throw new Error("Resposta inválida do ViaCEP");
  return { street: text(data.logradouro), neighborhood: text(data.bairro), city, state };
}

/**
 * Aplica o resultado de um CEP novo ao endereço do formulário.
 * - manual: campos que o cliente editou à mão depois de mudar o CEP (nunca são sobrescritos)
 * - previousAuto: valores que a busca anterior preencheu.
 * Se o novo CEP não traz rua/bairro, limpa o valor atual quando ele veio de uma busca anterior
 * ou quando a cidade mudou (rua/bairro de outra cidade, ex.: endereço salvo reaberto); na mesma cidade, mantém.
 */
export function mergeCepAddress(
  current: CepAddress,
  found: CepAddress,
  manual: ReadonlySet<CepField>,
  previousAuto: Partial<CepAddress>,
): CepAddress {
  // "Sao Paulo" salvo sem acento e "São Paulo" do ViaCEP são a mesma cidade
  const plain = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
  const same = (a: string, b: string) => plain(a) === plain(b);
  const cityChanged = !same(current.city, found.city) || !same(current.state, found.state);
  const next = { ...current };
  for (const field of CEP_FIELDS) {
    if (manual.has(field)) continue;
    if (found[field]) next[field] = found[field];
    else if (current[field] && (cityChanged || current[field] === previousAuto[field])) next[field] = "";
  }
  return next;
}

// Lança erro em falha de rede, tempo esgotado ou resposta inválida; devolve null se o CEP não existe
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
