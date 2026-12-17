import type { FieldName } from './item-form';
import type { Violation } from './types';

/** Para onde o foco vai quando a pessoa pede "Ir ao item": o campo do editor que corrige o erro, ou os botões de decisão. Sem campo certo, o foco fica na linha. */
export function focusFor(v: Pick<Violation, 'rule' | 'detail'>): FieldName | 'pending' | null {
  switch (v.rule) {
    case 'R12': return 'pending';
    case 'R03': case 'R05': case 'R06': case 'R09': case 'R10': return 'exercise';
    case 'R08': case 'W01': return 'loadKind';
    case 'R11': return 'reps';
    case 'R04': {
      const reason = v.detail.reason;
      return reason === 'load' ? 'loadKind' : reason === 'max' ? 'rpe' : reason === 'high_impact' ? 'exercise' : null;
    }
    default: return null;
  }
}
