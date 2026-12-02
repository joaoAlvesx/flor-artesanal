import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

async function requestAccountData(body: { action: "export" } | { action: "delete"; confirmEmail: string }) {
  const { data, error } = await supabase.functions.invoke<Json>("account-data", { body });
  if (!error && data) return data;
  const payload = error instanceof FunctionsHttpError
    ? await error.context.json().catch(() => null)
    : null;
  throw new Error(payload?.error?.message || "Não foi possível concluir a solicitação. Tente novamente.");
}

export async function downloadAccountData() {
  const data = await requestAccountData({ action: "export" });
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `gostodumatu-meus-dados-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function deleteAccount(confirmEmail: string) {
  return requestAccountData({ action: "delete", confirmEmail });
}
