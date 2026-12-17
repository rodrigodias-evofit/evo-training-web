'use client';
import { useDetail, type Detail } from '@/features/shared';
import { fetchDiff, fetchValidation, fetchWeekVersion, type Diff, type Validation } from './api';

/** Versão (rota 50), na visão do treinador. Outra visão (aluno) conta como sem acesso. */
export function useWeekVersion(versionId: string) {
  return useDetail(() => fetchWeekVersion(versionId));
}

/** Validação (rota 52) e diferença (rota 53) juntas: o primeiro problema que aparecer vale para a tela toda. */
export function useApprovalData(versionId: string) {
  const validation = useDetail(() => fetchValidation(versionId));
  const diff = useDetail(() => fetchDiff(versionId));
  const states = [validation.state, diff.state];
  const failed = (['revoked', 'forbidden', 'offline', 'error', 'notFound'] as const).find((s) => states.some((x) => x.status === s));
  const state: Detail<{ validation: Validation; diff: Diff }> = failed ? { status: failed }
    : validation.state.status === 'ready' && diff.state.status === 'ready' ? { status: 'ready', data: { validation: validation.state.data, diff: diff.state.data } } : { status: 'loading' };
  return {
    state, slow: validation.slow || diff.slow,
    reload: async () => { await Promise.all([validation.reload(), diff.reload()]); },
    /** Lê a validação de novo sem apagar a tela (depois de uma recusa da aprovação). */
    refreshValidation: () => validation.reload(true),
  };
}
