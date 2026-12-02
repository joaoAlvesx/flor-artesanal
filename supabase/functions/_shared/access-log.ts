import { isIP } from "node:net";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

type AccessEvent = "login" | "admin_access" | "checkout" | "payment" | "account_export" | "account_delete";

export async function recordAccess(admin: SupabaseClient, request: Request, userId: string, event: AccessEvent) {
  try {
    const first = request.headers.get("x-forwarded-for")?.split(",", 1)[0].trim() ?? "";
    const agent = request.headers.get("user-agent");
    const { error } = await admin.rpc("record_access_event", {
      actor: userId,
      kind: event,
      address: isIP(first) && !first.includes("%") ? first : null,
      agent: agent === null ? null : Array.from(agent).slice(0, 300).join(""),
    });
    if (error) throw error;
  } catch {
    console.error("Não foi possível registrar o acesso.");
  }
}
