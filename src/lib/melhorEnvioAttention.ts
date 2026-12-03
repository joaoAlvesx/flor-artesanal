// Sem imports com "@/" para rodar em scripts/check-melhor-envio-attention.mjs.
type Status = {
  mock: boolean;
  connection: null | { access_expires_at: string; refresh_expires_at: string };
};

export type MelhorEnvioAttention = { severity: "error" | "warning"; title: string; description: string };

const DAY = 24 * 60 * 60 * 1000;

// A renovação diária troca o token quando faltam 7 dias. Se faltam 3 ou menos, ela não está rodando.
export function melhorEnvioAttention(status: Status | null, now = Date.now()): MelhorEnvioAttention | null {
  if (!status || status.mock) return null;
  if (!status.connection) {
    return { severity: "error", title: "Melhor Envio não conectado", description: "Os clientes não conseguem calcular o frete. Autorize o Melhor Envio em Integrações." };
  }
  const refreshLeft = new Date(status.connection.refresh_expires_at).getTime() - now;
  const accessLeft = new Date(status.connection.access_expires_at).getTime() - now;
  if (!(refreshLeft > 0)) {
    return { severity: "error", title: "Autorização do Melhor Envio expirada", description: "Os clientes não conseguem calcular o frete. Clique em Autorizar novamente em Integrações." };
  }
  if (refreshLeft <= 10 * DAY || accessLeft <= 3 * DAY) {
    const days = Math.max(1, Math.ceil(refreshLeft / DAY));
    return {
      severity: "warning",
      title: `Autorização do Melhor Envio vence em ${days} ${days === 1 ? "dia" : "dias"}`,
      description: "A renovação automática não aconteceu. Em Integrações, clique em Renovar token agora; se falhar, autorize novamente.",
    };
  }
  return null;
}
