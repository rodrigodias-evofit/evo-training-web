import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { violation } from './test-fixtures';
import { ViolationsPanel } from './violations-panel';
import { WarningsPanel } from './warnings-panel';

const CUT = 'Corte um acessório ou divida o dia em Parte 1 e Parte 2.';
const go = () => true;

describe('painel de erros e avisos', () => {
  it('mostra a regra, o título, o dia e a saída que a API mandou (R05 com substituto, R07)', () => {
    render(<ViolationsPanel stale={false} canGo={go} onGo={vi.fn()} errors={[
      violation('R05', { code: 'EQUIPMENT_MISSING', suggestion: 'Troque por Agachamento goblet.', dayIndex: 2 }),
      violation('R07', { suggestion: CUT, itemId: null, exerciseName: null, dayIndex: null }),
      violation('R05', { code: 'EQUIPMENT_MISSING', suggestion: null, exerciseName: 'Sem saída' }),
    ]} />);
    expect(screen.getAllByText('R05 · Título R05')).toHaveLength(2);
    expect(screen.getByText('Troque por Agachamento goblet.')).toBeInTheDocument();
    expect(screen.getByText(CUT)).toBeInTheDocument();
    expect(screen.getAllByText(/Troque por/)).toHaveLength(1); // R05 sem substituto não sugere nada
    expect(screen.getByText('Semana toda')).toBeInTheDocument();
  });
  it('não tem caixa nem botão de exceção para erro; "Ir ao item" some quando não há item', () => {
    const onGo = vi.fn();
    render(<ViolationsPanel stale={false} canGo={go} onGo={onGo} errors={[violation('R06'), violation('R07', { itemId: null })]} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /ignorar|dispensar|exceção|confirmo/i })).toBeNull();
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    expect(onGo).toHaveBeenCalledWith(expect.objectContaining({ rule: 'R06' }));
  });
  it('o aviso exige a caixa "Li e confirmo", uma por aviso', () => {
    render(<WarningsPanel stale={false} canGo={go} onGo={vi.fn()} warnings={[violation('W02', { suggestion: CUT }), violation('W03', { itemId: null })]} />);
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).not.toBeChecked();
    fireEvent.click(boxes[0]!);
    expect(boxes[0]).toBeChecked();
    expect(boxes[1]).not.toBeChecked();
    expect(screen.getByText(CUT)).toBeInTheDocument();
  });
  it('avisa quando a lista vale para a última versão salva', () => {
    render(<ViolationsPanel stale canGo={go} onGo={vi.fn()} errors={[]} />);
    expect(screen.getByText('Esta lista vale para a última versão salva. Salve para atualizar.')).toBeInTheDocument();
    expect(screen.getByText('Nenhum erro.')).toBeInTheDocument();
  });
});
