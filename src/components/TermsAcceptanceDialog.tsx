import { useState } from "react";
import { Link } from "react-router-dom";
import { LoaderCircle } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { acceptCurrentTerms } from "@/lib/consent";
import { LEGAL } from "@/lib/legal";

type TermsAcceptanceDialogProps = {
  open: boolean;
  onAccepted: () => void;
  cancelLabel: string;
  onCancel: () => void;
};

// Usado no acesso a rotas protegidas (Google, versão nova) e no checkout quando o servidor responde TERMS_NOT_ACCEPTED.
export default function TermsAcceptanceDialog({ open, onAccepted, cancelLabel, onCancel }: TermsAcceptanceDialogProps) {
  const { user } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const accept = async () => {
    if (!user) return;
    setSubmitting(true);
    setErrorMessage("");
    try {
      await acceptCurrentTerms(user.id);
      onAccepted();
    } catch {
      setErrorMessage("Não foi possível registrar o aceite. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AlertDialog open={open}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="font-artisan">Termos de Uso e Política de Privacidade</AlertDialogTitle>
          <AlertDialogDescription>
            Para continuar, leia e aceite os{" "}
            <Link to="/termos" target="_blank" className="text-primary-text underline">Termos de Uso</Link> e a{" "}
            <Link to="/privacidade" target="_blank" className="text-primary-text underline">Política de Privacidade</Link>{" "}
            (versão {LEGAL.versao}).
          </AlertDialogDescription>
        </AlertDialogHeader>
        {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel} disabled={submitting}>{cancelLabel}</AlertDialogCancel>
          <Button onClick={accept} disabled={submitting}>
            {submitting && <LoaderCircle className="animate-spin" />}
            Aceitar e continuar
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
