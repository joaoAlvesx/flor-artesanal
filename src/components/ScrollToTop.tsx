import { useEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

// O router troca de página sem mexer na rolagem: sem isto, clicar em "Produtos" no rodapé abre /produtos já no rodapé.
// Links com #âncora ficam com a página Index; "voltar" (POP) mantém a posição que o navegador restaura.
const ScrollToTop = () => {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    if (hash || navigationType === "POP") return;
    window.scrollTo({ top: 0 });
  }, [pathname, hash, navigationType]);

  return null;
};

export default ScrollToTop;
