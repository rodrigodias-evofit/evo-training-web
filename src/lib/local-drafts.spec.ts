import { beforeEach, expect, it } from 'vitest';
import { clearLocalDrafts } from './local-drafts';

beforeEach(() => sessionStorage.clear());
it('ao sair da conta, apaga todo rascunho guardado na aba e nada mais', () => {
  sessionStorage.setItem('evo.week-review.draft.1', 'a');
  sessionStorage.setItem('evo.week-review.draft.2', 'b');
  sessionStorage.setItem('evo.outra', 'c');
  clearLocalDrafts();
  expect(Object.keys(sessionStorage)).toEqual(['evo.outra']);
});
