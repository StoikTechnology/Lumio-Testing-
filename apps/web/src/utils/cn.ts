/** Joins class names, skipping empty values. Keeps class strings out of the customer copy scan. */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
