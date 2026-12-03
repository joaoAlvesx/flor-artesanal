import logoLight from "@/assets/logo.svg";
import logoDark from "@/assets/logo-dark.svg";
import { cn } from "@/lib/utils";

// O marrom do logo some no fundo escuro: a versão "dark" troca só o marrom por um tom claro
const Logo = ({ className, alt = "Gostodumatu" }: { className?: string; alt?: string }) => (
  <>
    <img src={logoLight} alt={alt} className={cn("dark:hidden", className)} />
    <img src={logoDark} alt={alt} className={cn("hidden dark:block", className)} />
  </>
);

export default Logo;
