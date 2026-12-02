// Mesma política configurada no Supabase Auth (minimum_password_length 10 + lower_upper_letters_digits)
// e em supabase/functions/create-producer/index.ts.
export const PASSWORD_HINT = "Use pelo menos 10 caracteres, com letras maiúsculas, minúsculas e números.";

export function passwordProblem(password: string): string | null {
  if (password.length < 10) return "A senha precisa ter pelo menos 10 caracteres.";
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) {
    return "A senha precisa ter letras maiúsculas, minúsculas e números.";
  }
  return null;
}
