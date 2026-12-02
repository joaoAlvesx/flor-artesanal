import { supabase } from "@/integrations/supabase/client";

export function logAccountAccess(event: "login" | "admin_access", token: string): void {
  void supabase.functions.invoke("access-log", {
    headers: { Authorization: `Bearer ${token}` },
    body: { event },
  }).catch(() => undefined);
}
