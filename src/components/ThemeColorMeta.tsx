import { useEffect } from "react";
import { useTheme } from "next-themes";

// Barra do navegador no celular acompanha o tema escolhido no site (o padrão do index.html é o claro)
const ThemeColorMeta = () => {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", resolvedTheme === "dark" ? "#141210" : "#faf8f5");
  }, [resolvedTheme]);
  return null;
};

export default ThemeColorMeta;
