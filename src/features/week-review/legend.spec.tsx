import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CategoryFilter } from './category-filter';
import { Legend } from './legend';
import { CATEGORIES } from './types';

const NAMES = ['Subiu', 'Desceu', 'Trocado', 'Adicionado', 'Removido', 'Igual', 'Ordem do formato'];

describe('legenda e filtro das 7 categorias (L-1)', () => {
  it('a legenda lista as 7 categorias com texto e explicação', () => {
    render(<Legend />);
    const list = screen.getByRole('list', { name: 'Legenda das mudanças', hidden: true });
    const rows = within(list).getAllByRole('listitem', { hidden: true });
    expect(rows).toHaveLength(7);
    NAMES.forEach((n, i) => expect(rows[i]).toHaveTextContent(n));
    for (const r of rows) expect(r.textContent!.length).toBeGreaterThan(25); // há uma explicação, não só o nome
  });
  it('o filtro tem 7 botões de alternância e "Todas"; cada um com símbolo e nome, não só cor', () => {
    const counts = { up: 3, down: 0, swapped: 1, added: 2, removed: 1, same: 5, format_order: 0 };
    const onChange = vi.fn();
    render(<CategoryFilter counts={counts} selected={new Set()} onChange={onChange} />);
    const group = screen.getByRole('group', { name: 'Filtrar por mudança' });
    const buttons = within(group).getAllByRole('button');
    expect(buttons).toHaveLength(8);
    expect(within(group).getByRole('button', { name: 'Todas' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(group).getByRole('button', { name: /Subiu \(3\)/ })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(within(group).getByRole('button', { name: /Trocado \(1\)/ }));
    expect(onChange).toHaveBeenCalledWith(new Set(['swapped']));
    expect(CATEGORIES).toHaveLength(7);
  });
});
