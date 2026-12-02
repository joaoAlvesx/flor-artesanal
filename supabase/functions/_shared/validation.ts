// manter igual a src/lib/validation.ts
export const BRAZILIAN_UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");

function documentDigits(value: string) {
  return value.replace(/[ ./-]/g, "");
}

function validDocument(value: string, length: number) {
  const digits = documentDigits(value);
  if (digits.length !== length || !/^\d+$/.test(digits) || /^(\d)\1+$/.test(digits)) return false;
  for (let position = length - 2; position < length; position++) {
    let sum = 0;
    for (let i = 0; i < position; i++) {
      const weight = length === 11 ? position + 1 - i : (position - 1 - i) % 8 + 2;
      sum += Number(digits[i]) * weight;
    }
    const remainder = sum % 11;
    if (Number(digits[position]) !== (remainder < 2 ? 0 : 11 - remainder)) return false;
  }
  return true;
}

export const isValidCpf = (value: string) => validDocument(value, 11);
export const isValidCnpj = (value: string) => validDocument(value, 14);
export const isValidTaxId = (value: string) => isValidCpf(value) || isValidCnpj(value);
export function isValidPhone(value: string) {
  const digits = value.replace(/[ ()-]/g, "");
  return /^[1-9]\d{9,10}$/.test(digits) && Number(digits.slice(0, 2)) >= 11;
}
