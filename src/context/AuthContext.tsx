import { logAccountAccess } from "@/lib/accessLog";
import { AuthContext, type AuthContextValue } from "./useAuth";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";



export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === "SIGNED_IN" && nextSession) {
        // O callback de autenticação precisa liberar o lock antes da chamada à função.
        setTimeout(() => logAccountAccess("login", nextSession.access_token), 0);
      }
      if (event === "SIGNED_OUT") {
        for (const key of Object.keys(sessionStorage)) {
          if (key.startsWith("gostodumatu:checkout:")) sessionStorage.removeItem(key);
        }
      }
      setSession(nextSession);
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    session,
    user: session?.user ?? null,
    loading,
    signOut: async () => {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    },
  }), [loading, session]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
