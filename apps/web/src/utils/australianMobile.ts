export function formatAustralianMobile(value: unknown): string {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 9);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

export function normaliseAustralianMobile(value: unknown): string {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('0061')) digits = digits.slice(4);
  if (digits.startsWith('61')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 9);
}

export function validateAustralianMobile(value: unknown): string | null {
  const digits = String(value || '').replace(/\D/g, '');
  if (!digits) return 'Enter your mobile number.';
  if (digits.length !== 9) return 'Enter all 9 digits after +61.';
  return null;
}

export function getFormattedMobileCursorPosition(formattedValue: string, digitsBeforeCursor: number): number {
  let counted = 0;
  for (let i = 0; i < formattedValue.length; i++) {
    if (counted === digitsBeforeCursor) return i;
    if (/\d/.test(formattedValue[i])) counted++;
  }
  return formattedValue.length;
}
