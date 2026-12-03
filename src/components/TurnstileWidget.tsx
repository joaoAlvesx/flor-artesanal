import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { loadTurnstile, TURNSTILE_SITE_KEY } from "@/lib/turnstile";

export interface TurnstileHandle { reset(): void }

const TurnstileWidget = forwardRef<TurnstileHandle, { onToken: (token: string | null) => void }>(
  function TurnstileWidget({ onToken }, ref) {
    const container = useRef<HTMLDivElement>(null);
    const widget = useRef<string | null>(null);
    const [failed, setFailed] = useState(false);
    // Recriar o widget (attempt) evita recarregar a página e perder o que já foi digitado
    const [attempt, setAttempt] = useState(0);
    const { resolvedTheme } = useTheme();
    const theme = resolvedTheme === "dark" ? "dark" : "light";

    useImperativeHandle(ref, () => ({
      reset() {
        onToken(null);
        if (widget.current !== null) window.turnstile?.reset(widget.current);
      },
    }), [onToken]);

    useEffect(() => {
      let active = true;
      function fail() {
        if (active) {
          onToken(null);
          setFailed(true);
        }
      }
      loadTurnstile().then(api => {
        if (!active || !container.current) return;
        widget.current = api.render(container.current, {
          sitekey: TURNSTILE_SITE_KEY, language: "pt-BR", theme, size: "flexible",
          callback(token) {
            if (active) {
              setFailed(false);
              onToken(token);
            }
          },
          "expired-callback": () => { if (active) onToken(null); },
          "error-callback": fail,
        });
      }).catch(fail);
      return () => {
        active = false;
        onToken(null);
        if (widget.current !== null) window.turnstile?.remove(widget.current);
        widget.current = null;
      };
    }, [onToken, theme, attempt]);

    return <div className="mx-auto w-full max-w-[300px]">
      <div ref={container} />
      {failed && (
        <div role="alert" className="space-y-2 text-center">
          <p className="text-sm text-destructive">Não foi possível carregar a verificação de segurança.</p>
          <Button type="button" variant="outline" size="sm" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>
            Tentar novamente
          </Button>
        </div>
      )}
    </div>;
  },
);

export default TurnstileWidget;
