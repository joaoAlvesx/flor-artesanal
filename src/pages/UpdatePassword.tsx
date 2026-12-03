import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, LoaderCircle } from "lucide-react";
import AuthCardLayout from "@/components/AuthCardLayout";
import PasswordInput from "@/components/PasswordInput";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { PASSWORD_HINT, passwordProblem } from "@/lib/password";
import { friendlyAuthError } from "@/lib/authErrors";

export default function UpdatePassword() {
  useDocumentTitle("Atualizar senha");
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage("");
    const weakPassword = passwordProblem(password);
    if (weakPassword) {
      setErrorMessage(weakPassword);
      return;
    }
    if (password !== confirmation) {
      setErrorMessage("As senhas não coincidem.");
      return;
    }
    setSubmitting(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSubmitting(false);
    if (error) setErrorMessage(friendlyAuthError(error, "Não foi possível atualizar a senha. Tente novamente."));
    else navigate("/minha-conta", { replace: true });
  };

  return (
    <AuthCardLayout title="Criar nova senha" description="Escolha uma senha segura para sua conta.">
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMessage && (
          <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertDescription>{errorMessage}</AlertDescription></Alert>
        )}
        <div className="space-y-2">
          <Label htmlFor="new-password">Nova senha</Label>
          <PasswordInput id="new-password" autoComplete="new-password" minLength={10} value={password} onChange={(event) => setPassword(event.target.value)} required />
          <p className="text-xs text-muted-foreground">{PASSWORD_HINT}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="password-confirmation">Confirmar nova senha</Label>
          <PasswordInput id="password-confirmation" autoComplete="new-password" minLength={10} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={submitting}>
          {submitting && <LoaderCircle className="animate-spin" />} Atualizar senha
        </Button>
      </form>
    </AuthCardLayout>
  );
}
