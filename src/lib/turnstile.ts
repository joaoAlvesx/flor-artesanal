const local = ["localhost", "127.0.0.1"].includes(window.location.hostname);
export const TURNSTILE_SITE_KEY = import.meta.env.DEV || local
  ? "1x00000000000000000000AA"
  : import.meta.env.VITE_TURNSTILE_SITE_KEY || "0x4AAAAAAGcK7k5pLFPtHQ8I";

let scriptReady: Promise<TurnstileApi> | undefined;

export function loadTurnstile(): Promise<TurnstileApi> {
  if (!scriptReady) {
    scriptReady = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      // Em falha, descarta script e promessa para que "Tentar novamente" baixe de novo
      const fail = () => {
        script.remove();
        scriptReady = undefined;
        reject(new Error("Turnstile indisponível"));
      };
      script.onload = () => window.turnstile ? resolve(window.turnstile) : fail();
      script.onerror = fail;
      document.head.appendChild(script);
    });
  }
  return scriptReady;
}

export function isCaptchaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  return ("code" in error && error.code === "captcha_failed")
    || ("message" in error && typeof error.message === "string" && /captcha/i.test(error.message));
}

export const CAPTCHA_ERROR = "Não foi possível confirmar que você não é um robô. Tente novamente.";
