import { CAPTCHA_ERROR, isCaptchaError } from "@/lib/turnstile";

// Mensagens do Supabase Auth chegam em inglês e às vezes técnicas: traduzimos as conhecidas e escondemos o resto.
const BY_CODE: Record<string, string> = {
  invalid_credentials: "E-mail ou senha incorretos.",
  email_not_confirmed: "Confirme seu e-mail antes de entrar. Procure a mensagem que enviamos (veja também o spam).",
  user_already_exists: "Já existe uma conta com este e-mail. Entre ou recupere sua senha.",
  email_exists: "Já existe uma conta com este e-mail. Entre ou recupere sua senha.",
  weak_password: "Senha fraca. Use uma senha mais longa e difícil de adivinhar.",
  same_password: "A nova senha precisa ser diferente da atual.",
  email_address_invalid: "Este e-mail não é válido.",
  over_email_send_rate_limit: "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
  over_request_rate_limit: "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
  signup_disabled: "Novos cadastros estão temporariamente desativados.",
  session_not_found: "Sua sessão expirou. Entre novamente.",
  otp_expired: "Este link expirou ou já foi usado. Solicite um novo link.",
};

export function friendlyAuthError(error: unknown, fallback = "Não foi possível concluir. Tente novamente."): string {
  if (isCaptchaError(error)) return CAPTCHA_ERROR;
  const code = typeof error === "object" && error && "code" in error ? String((error as { code?: unknown }).code ?? "") : "";
  if (BY_CODE[code]) return BY_CODE[code];
  if (error instanceof TypeError || (error instanceof Error && /fetch|network/i.test(error.message))) {
    return "Sem conexão com o servidor. Verifique sua internet e tente de novo.";
  }
  return fallback;
}

// Erros que chegam na URL de retorno (link de e-mail / OAuth)
export function callbackErrorMessage(code?: string | null, description = "") {
  if (code === "otp_expired" || /expired|already (?:been )?used/i.test(description)) return "Este link expirou ou já foi usado. Solicite um novo link.";
  if (code === "access_denied") return "O acesso não foi autorizado.";
  if (code === "invalid_request") return "O pedido de autenticação é inválido. Inicie o acesso novamente.";
  return "Não foi possível confirmar seu acesso. Tente entrar novamente.";
}
