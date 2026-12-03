import TurnstileWidget, { type TurnstileHandle } from "@/components/TurnstileWidget";
import { CAPTCHA_ERROR, isCaptchaError } from "@/lib/turnstile";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, LoaderCircle } from "lucide-react";
import AuthCardLayout from "@/components/AuthCardLayout";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authCallbackUrl } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";

export default function ForgotPassword() {
  useDocumentTitle("Recuperar senha");
  const widget = useRef<TurnstileHandle>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!captchaToken || submitting) return;
    setSubmitting(true);
    setErrorMessage("");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: authCallbackUrl("/atualizar-senha"), captchaToken,
      });
      if (error) throw error;
      setSent(true);
    } catch (error) {
      setErrorMessage(isCaptchaError(error) ? CAPTCHA_ERROR : error instanceof Error ? error.message : "Não foi possível enviar o link.");
    } finally {
      widget.current?.reset();
      setSubmitting(false);
    }
  };

  return (
    <AuthCardLayout title="Recuperar senha" description="Receba por e-mail um link seguro para criar uma nova senha.">
      {sent ? (
        <div className="space-y-4 text-center">
          <p className="text-sm text-muted-foreground">
            Se houver uma conta para <strong className="text-foreground">{email}</strong>, você receberá as instruções em instantes.
          </p>
          <Link to="/entrar" className="block text-sm font-medium text-primary-text hover:underline">Voltar para o login</Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMessage && (
            <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertDescription>{errorMessage}</AlertDescription></Alert>
          )}
          <div className="space-y-2">
            <Label htmlFor="recovery-email">E-mail</Label>
            <Input id="recovery-email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </div>
          <TurnstileWidget ref={widget} onToken={setCaptchaToken} />
          <Button type="submit" size="lg" className="w-full" disabled={!captchaToken || submitting}>
            {submitting && <LoaderCircle className="animate-spin" />} Enviar link de recuperação
          </Button>
          <Link to="/entrar" className="block text-center text-sm text-primary-text hover:underline">Voltar para o login</Link>
        </form>
      )}
    </AuthCardLayout>
  );
}
