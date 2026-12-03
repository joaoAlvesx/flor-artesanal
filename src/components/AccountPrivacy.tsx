import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/context/useAuth";
import { useCart } from "@/context/useCart";
import { useWishlist } from "@/context/useWishlist";
import { useToast } from "@/hooks/use-toast";
import { deleteAccount, downloadAccountData } from "@/lib/account";

export default function AccountPrivacy() {
  const { user, signOut } = useAuth();
  const { clear } = useCart();
  const { clearWishlist } = useWishlist();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<"delete" | "export" | null>(null);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [errorText, setErrorText] = useState("");

  async function perform(action: "delete" | "export") {
    if (busy) return;
    setBusy(action);
    setErrorText("");
    try {
      if (action === "export") {
        await downloadAccountData();
      } else {
        await deleteAccount(email);
        clear();
        clearWishlist();
        let signedOut = true;
        try { await signOut(); } catch { signedOut = false; }
        toast({ title: "Conta excluída", description: signedOut ? undefined : "Não foi possível encerrar a sessão neste dispositivo. Use Sair quando a conexão voltar." });
        navigate("/", { replace: true });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Tente novamente em instantes.";
      if (action === "delete") setErrorText(message);
      else toast({ title: "Não foi possível baixar os dados", description: message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card id="privacidade" className="scroll-mt-20 lg:col-span-2">
      <CardHeader><CardTitle className="font-artisan">Privacidade e dados</CardTitle></CardHeader>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Button variant="outline" disabled={!!busy} onClick={() => perform("export")}>
          {busy === "export" ? "Preparando arquivo…" : "Baixar meus dados (JSON)"}
        </Button>
        <AlertDialog open={open} onOpenChange={next => {
          if (busy) return;
          setEmail("");
          setErrorText("");
          setOpen(next);
        }}>
          <AlertDialogTrigger asChild><Button variant="destructive" disabled={!!busy}>Excluir minha conta</Button></AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir sua conta?</AlertDialogTitle>
              <AlertDialogDescription>
                Você perderá o acesso à conta. Seus dados de contato, endereços e cotações serão apagados.
                Para cumprir obrigações fiscais, guardamos nome, CPF/CNPJ, itens e valores dos pedidos por 5 anos após o ano da compra.
                Mantemos o registro de aceite dos documentos. A exclusão é definitiva.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Label htmlFor="delete-account-email">Digite o e-mail da sua conta para confirmar</Label>
            <Input id="delete-account-email" type="email" value={email} onChange={e => setEmail(e.target.value)} disabled={!!busy} />
            {errorText && <p role="alert" className="text-sm text-destructive">{errorText}</p>}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={!!busy}>Cancelar</AlertDialogCancel>
              <Button variant="destructive" disabled={!!busy || !user?.email || email.trim().toLowerCase() !== user.email.toLowerCase()} onClick={() => perform("delete")}>
                {busy === "delete" ? "Excluindo…" : "Confirmar exclusão"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}
