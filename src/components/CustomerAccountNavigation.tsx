import { Link, useNavigate } from "react-router-dom";
import { LogOut, MapPinHouse, PackageSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/context/useAuth";
import { cn } from "@/lib/utils";

const tabs = [
  { key: "account", to: "/minha-conta", label: "Dados e endereços", icon: MapPinHouse },
  { key: "orders", to: "/minha-conta/pedidos", label: "Pedidos", icon: PackageSearch },
] as const;

export default function CustomerAccountNavigation({ active }: { active: "account" | "orders" }) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const email = user?.email ?? "";

  const handleSignOut = async () => {
    try {
      await signOut();
      navigate("/", { replace: true });
    } catch (error) {
      toast({
        title: "Não foi possível sair",
        description: error instanceof Error ? error.message : undefined,
        variant: "destructive",
      });
    }
  };

  return (
    <div className="mb-6 space-y-4 md:mb-8">
      <div className="flex items-center gap-3">
        <div aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary font-artisan text-xl font-bold uppercase text-primary-foreground">
          {email.charAt(0) || "?"}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-artisan text-2xl font-bold leading-tight">Minha conta</h1>
          <p className="truncate text-sm text-muted-foreground">{email}</p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={handleSignOut} className="shrink-0">
          <LogOut /> Sair
        </Button>
      </div>

      <nav aria-label="Seções da conta" className="grid grid-cols-2 rounded-lg bg-muted p-1 md:inline-grid md:w-auto">
        {tabs.map(({ key, to, label, icon: Icon }) => (
          <Link
            key={key}
            to={to}
            aria-current={active === key ? "page" : undefined}
            className={cn(
              "flex h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors",
              active === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
