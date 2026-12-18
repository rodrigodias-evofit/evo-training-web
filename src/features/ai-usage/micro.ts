/** Valores da rota 24 chegam em milionésimos de dólar (1.000.000 micro = 1 USD). */
export const MICRO_PER_USD = 1_000_000;

const usd = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD' });

/** Valor em dólar no formato brasileiro, por exemplo `US$ 1,50`. */
export const formatUsd = (micro: number): string => usd.format(micro / MICRO_PER_USD);

/** Nível de uso do mês: sem limite definido, normal, 80% ou mais, ou limite atingido. */
export type UsageLevel = 'unset' | 'ok' | 'warn' | 'over';

/**
 * Compara o gasto mais a reserva com o limite, como a API faz para `warn80`. A conta usa inteiros (sem divisão), então
 * 799.999 de 1.000.000 fica abaixo de 80% e 800.000 já conta. Limite 0 ou negativo quer dizer "não definido".
 */
export function usageLevel(spentMicro: number, reservedMicro: number, limitMicro: number): UsageLevel {
  if (!(limitMicro > 0)) return 'unset';
  const used = spentMicro + reservedMicro;
  if (used >= limitMicro) return 'over';
  return used * 100 >= limitMicro * 80 ? 'warn' : 'ok';
}

/** Porcentagem inteira do limite já usada (gasto mais reserva), arredondada para baixo. Sem limite: `null`. */
export function usagePercent(spentMicro: number, reservedMicro: number, limitMicro: number): number | null {
  if (!(limitMicro > 0)) return null;
  return Math.floor(((spentMicro + reservedMicro) * 100) / limitMicro);
}
