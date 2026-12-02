import { supabase } from "@/integrations/supabase/client";
import { LEGAL } from "@/lib/legal";

// Cada rota protegida monta o próprio ProtectedRoute; o cache evita repetir a consulta a cada navegação.
const acceptedUsers = new Set<string>();

// true quando o usuário aceitou Termos e Política na versão vigente.
export async function hasAcceptedCurrentTerms(userId: string): Promise<boolean> {
  if (acceptedUsers.has(userId)) return true;
  const { data, error } = await supabase
    .from("consent_records")
    .select("document")
    .eq("user_id", userId)
    .eq("version", LEGAL.versao);
  if (error) throw error;
  const documents = new Set(data.map(({ document }) => document));
  const accepted = documents.has("terms") && documents.has("privacy");
  if (accepted) acceptedUsers.add(userId);
  return accepted;
}

export async function acceptCurrentTerms(userId: string): Promise<void> {
  const { error } = await supabase.rpc("accept_legal_documents", { target_version: LEGAL.versao });
  if (error) throw error;
  acceptedUsers.add(userId);
}
