import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, LoaderCircle } from "lucide-react";
import AuthCardLayout from "@/components/AuthCardLayout";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { safeRedirectPath } from "@/lib/auth";
import { callbackErrorMessage } from "@/lib/authErrors";
import { supabase } from "@/integrations/supabase/client";

export default function AuthCallback() {
  useDocumentTitle("Confirmar acesso");
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;
    const finishAuthentication = async () => {
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const param = (name: string) => searchParams.get(name) ?? fragment.get(name);
      const code = param("error_code") ?? param("error");
      const description = param("error_description");
      if (description !== null || code !== null) {
        setErrorMessage(callbackErrorMessage(code, description ?? ""));
        return;
      }

      const next = safeRedirectPath(searchParams.get("next"));
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (!active) return;
      if (sessionError) {
        setErrorMessage(callbackErrorMessage(sessionError.code, sessionError.message));
        return;
      }

      if (!sessionData.session) {
        const code = searchParams.get("code");
        if (!code) {
          setErrorMessage("O link de autenticação é inválido ou expirou.");
          return;
        }
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!active) return;
        if (error) {
          setErrorMessage(callbackErrorMessage(error.code, error.message));
          return;
        }
      }

      navigate(next, { replace: true });
    };

    void finishAuthentication();
    return () => { active = false; };
  }, [navigate, searchParams]);

  return (
    <AuthCardLayout
      title={errorMessage ? "Não foi possível entrar" : "Autenticando"}
      description={errorMessage ? "O link usado não pôde ser confirmado." : "Estamos concluindo o acesso à sua conta."}
    >
      {errorMessage ? (
        <div className="space-y-3">
          <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertDescription>{errorMessage}</AlertDescription></Alert>
          {/* Link de recuperação de senha vencido: o caminho útil é pedir outro */}
          {searchParams.get("next") === "/atualizar-senha" && (
            <Button size="lg" className="w-full" onClick={() => navigate("/recuperar-senha", { replace: true })}>Solicitar novo link</Button>
          )}
          <Button size="lg" variant={searchParams.get("next") === "/atualizar-senha" ? "outline" : "default"} className="w-full" onClick={() => navigate("/entrar", { replace: true })}>Voltar para o login</Button>
        </div>
      ) : (
        <div className="flex items-center justify-center gap-3 py-8 text-muted-foreground">
          <LoaderCircle className="h-6 w-6 animate-spin text-primary-text" /> <span role="status">Aguarde um instante…</span>
        </div>
      )}
    </AuthCardLayout>
  );
}
