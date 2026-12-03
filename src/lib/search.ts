// Busca sem acento e sem diferença de maiúsculas ("geleia" acha "Geléia")
export const normalize = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export const matches = (haystack: string, query: string) => normalize(haystack).includes(normalize(query.trim()));
