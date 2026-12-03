import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertCircle, LoaderCircle } from "lucide-react";
import AuthCardLayout from "@/components/AuthCardLayout";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { safeRedirectPath } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";

function authErrorMessage(code?: string | null, description = "") {
  if (code === "otp_expired" || /expired|already (?:been )?used/i.test(description)) return "Este link expirou ou já foi usado. Solicite um novo link.";
  if (code === "access_denied") return "O acesso não foi autorizado.";
  if (code === "invalid_request") return "O pedido de autenticação é inválido. Inicie o acesso novamente.";
  return "Não foi possível confirmar seu acesso. Tente entrar novamente.";
}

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
        setErrorMessage(authErrorMessage(code, description ?? ""));
        return;
      }

      const next = safeRedirectPath(searchParams.get("next"));
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (!active) return;
      if (sessionError) {
        setErrorMessage(authErrorMessage(sessionError.code, sessionError.message));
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
          setErrorMessage(authErrorMessage(error.code, error.message));
          return;
        }
      }

      navigate(next, { replace: true });
    };

    void finishAuthentication();
    return () => { active = false; };
  }, [navigate, searchParams]);

  return (
    <AuthCardLayout title="Autenticando" description="Estamos concluindo o acesso à sua conta.">
      {errorMessage ? (
        <div className="space-y-4">
          <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertDescription>{errorMessage}</AlertDescription></Alert>
          <Button className="w-full" onClick={() => navigate("/entrar", { replace: true })}>Voltar para o login</Button>
        </div>
      ) : (
        <div className="flex items-center justify-center gap-3 py-8 text-muted-foreground">
          <LoaderCircle className="h-6 w-6 animate-spin text-primary-text" /> Aguarde um instante…
        </div>
      )}
    </AuthCardLayout>
  );
}
