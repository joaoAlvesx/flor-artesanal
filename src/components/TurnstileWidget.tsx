import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { loadTurnstile, TURNSTILE_SITE_KEY } from "@/lib/turnstile";

export interface TurnstileHandle { reset(): void }

const TurnstileWidget = forwardRef<TurnstileHandle, { onToken: (token: string | null) => void }>(
  function TurnstileWidget({ onToken }, ref) {
    const container = useRef<HTMLDivElement>(null);
    const widget = useRef<string | null>(null);
    const [failed, setFailed] = useState(false);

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
          sitekey: TURNSTILE_SITE_KEY, language: "pt-BR", theme: "light", size: "flexible",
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
    }, [onToken]);

    return <div className="mx-auto w-full max-w-[300px]">
      <div ref={container} />
      {failed && <p role="alert" className="text-sm text-destructive">Não foi possível carregar a verificação de segurança. Recarregue a página.</p>}
    </div>;
  },
);

export default TurnstileWidget;
