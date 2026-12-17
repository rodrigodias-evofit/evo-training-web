import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { WodBoard } from './api';
import { BoardGroups, formatTimeMs } from './board-view';
import { ID, WOD_ID } from './test-fixtures';

const entry = (n: number, over: Partial<WodBoard['groups'][number]['entries'][number]> = {}) => ({
  position: n, athleteId: ID(40 + n), athleteName: `Aluno ${n} Exemplo`, isMe: false, timeMs: null, rounds: null, extraReps: null, loadKg: null, performedAt: '2026-12-15T13:00:00.000Z', ...over,
});
const board: WodBoard = {
  wodId: WOD_ID(1),
  groups: [
    { scale: 'rx', resultKind: 'time', entries: [entry(1, { timeMs: 60000 }), entry(2, { timeMs: 75000, isMe: true }), entry(3, { timeMs: 90000, athleteName: null })] },
    { scale: 'rx', resultKind: 'load', entries: [entry(1, { athleteId: ID(51), athleteName: 'Aluna Carga Exemplo', loadKg: 100 }), entry(2, { athleteId: ID(52), athleteName: 'Aluna Meia Exemplo', loadKg: 82.5 })] },
    { scale: 'scaled', resultKind: 'time', entries: [entry(1, { athleteId: ID(61), athleteName: 'Aluno Escalado Exemplo', timeMs: 120000 })] },
    { scale: 'scaled', resultKind: 'rounds_reps', entries: [entry(1, { athleteId: ID(62), athleteName: 'Aluna Rounds Exemplo', rounds: 5, extraReps: 10 })] },
  ],
};

describe('BoardGroups', () => {
  it('mostra Rx e escalada em seções separadas, na ordem da API, cada tipo em uma tabela', () => {
    render(<BoardGroups board={board} />);
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['Rx', 'Escalada']);
    const rx = screen.getByRole('region', { name: 'Rx' });
    const scaled = screen.getByRole('region', { name: 'Escalada' });
    expect(within(rx).getAllByRole('table').map((t) => t.getAttribute('aria-label'))).toEqual(['Rx: Tempo', 'Rx: Carga']);
    expect(within(scaled).getAllByRole('table').map((t) => t.getAttribute('aria-label'))).toEqual(['Escalada: Tempo', 'Escalada: Rounds e repetições']);
    expect(within(rx).queryByText('Aluno Escalado Exemplo')).toBeNull();
    expect(within(scaled).queryByText('Aluno 1 Exemplo')).toBeNull();
    expect(within(scaled).getByText('Aluno Escalado Exemplo')).toBeInTheDocument();
  });
  it('mostra o resultado de cada tipo: tempo, carga e rounds com repetições', () => {
    render(<BoardGroups board={board} />);
    const time = screen.getByRole('table', { name: 'Rx: Tempo' });
    expect(within(time).getByText('1:00')).toBeInTheDocument();
    expect(within(time).getByText('1:15')).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Rx: Carga' })).getAllByText(/kg$/).map((n) => n.textContent)).toEqual(['100 kg', '82,5 kg']);
    expect(screen.getByText('5 rounds + 10')).toBeInTheDocument();
  });
  it('escreve "Aluno" só quando o nome é nulo e destaca a linha do próprio aluno', () => {
    render(<BoardGroups board={board} />);
    const time = screen.getByRole('table', { name: 'Rx: Tempo' });
    const rows = within(time).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText('Aluno 1 Exemplo')).toBeInTheDocument();
    expect(within(rows[0]!).queryByText(/Você/)).toBeNull();
    expect(within(rows[1]!).getByText('Aluno 2 Exemplo (Você)').tagName).toBe('STRONG');
    expect(within(rows[2]!).getByText('Aluno')).toBeInTheDocument();
    expect(within(rows[0]!).queryByText('Aluno', { exact: true })).toBeNull();
    expect(within(rows[1]!).queryByText('Aluno', { exact: true })).toBeNull();
  });
  it('sem resultados mostra a mensagem de vazio', () => {
    render(<BoardGroups board={{ wodId: WOD_ID(1), groups: [] }} />);
    expect(screen.getByText('Ninguém registrou resultado neste WOD ainda.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('formatTimeMs', () => {
  it('formata minutos, horas e fração', () => {
    expect(formatTimeMs(90000)).toBe('1:30');
    expect(formatTimeMs(5000)).toBe('0:05');
    expect(formatTimeMs(3_725_000)).toBe('1:02:05');
    expect(formatTimeMs(61_500)).toBe('1:01,5');
    expect(formatTimeMs(61_050)).toBe('1:01,05');
  });
});
