import { apiBrowser } from '@/api/browser';
import type { components } from '@/api/schema';

export type AiUsage = components['schemas']['AiUsageResponse'];
export type AiUsageByKind = components['schemas']['AiUsageByKind'];
export type AiKind = AiUsageByKind['kind'];

/** Ordem fixa das linhas da tabela por tipo. `bodyfat_demo` fica sempre em 0 nesta versão. */
export const AI_KINDS: readonly AiKind[] = ['week', 'meal', 'bodyfat_demo'];

/** Rota 24: uso de IA da equipe no mês corrente (só administrador). */
export const getAiUsage = () => apiBrowser.GET('/v1/team/ai-usage');

/** Uma linha por tipo, na ordem de `AI_KINDS`, com zero para o tipo que a API não trouxe. Tipos repetidos são somados. */
export function rowsByKind(byKind: readonly AiUsageByKind[]): AiUsageByKind[] {
  return AI_KINDS.map((kind) => byKind.filter((k) => k.kind === kind).reduce<AiUsageByKind>(
    (acc, k) => ({ kind, calls: acc.calls + k.calls, succeeded: acc.succeeded + k.succeeded, failed: acc.failed + k.failed, costMicro: acc.costMicro + k.costMicro }),
    { kind, calls: 0, succeeded: 0, failed: 0, costMicro: 0 },
  ));
}
