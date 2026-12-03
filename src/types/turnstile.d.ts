interface TurnstileApi {
  render(container: HTMLElement, options: {
    sitekey: string;
    language: "pt-BR";
    theme: "light" | "dark" | "auto";
    size: "flexible";
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
  }): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

interface Window {
  turnstile?: TurnstileApi;
}
