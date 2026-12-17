/** Aceita vírgula ou ponto e até duas casas. Os limites (maior que 0 e até 999) são da API. */
export function parseKg(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(t)) return null;
  return Number(t.replace(',', '.'));
}
/** Texto em português: vírgula decimal, sem casas inúteis. */
export const kgText = (n: number): string => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n);
