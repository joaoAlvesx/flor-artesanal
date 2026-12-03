import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { LoaderCircle } from "lucide-react";
import TermsAcceptanceDialog from "@/components/TermsAcceptanceDialog";
import { useAuth } from "@/context/useAuth";
import { hasAcceptedCurrentTerms } from "@/lib/consent";

type ConsentState = "checking" | "accepted" | "required";

function Loading() {
  return (
    <div role="status" aria-label="Carregando sessão" className="flex min-h-screen items-center justify-center bg-background">
      <LoaderCircle className="h-8 w-8 animate-spin text-primary-text" />
    </div>
  );
}

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [consent, setConsent] = useState<ConsentState>("checking");
  const userId = user?.id;

  // Aqui, e não no AuthCallback, porque cobre Google, login por senha e a troca de versão dos termos.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    setConsent("checking");
    hasAcceptedCurrentTerms(userId)
      .then((accepted) => { if (active) setConsent(accepted ? "accepted" : "required"); })
      .catch((error) => {
        // Falha ao consultar não bloqueia a conta: o checkout-session exige o aceite de qualquer forma.
        console.error("Não foi possível consultar o aceite dos termos:", error);
        if (active) setConsent("accepted");
      });
    return () => { active = false; };
  }, [userId]);

  if (loading) return <Loading />;

  if (!user) {
    const redirect = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/entrar?redirect=${encodeURIComponent(redirect)}`} replace />;
  }

  if (consent === "checking") return <Loading />;

  if (consent === "required") {
    return (
      <>
        <Loading />
        <TermsAcceptanceDialog
          open
          onAccepted={() => setConsent("accepted")}
          cancelLabel="Sair"
          onCancel={() => { void signOut().then(() => navigate("/", { replace: true })); }}
        />
      </>
    );
  }

  return <>{children}</>;
}
