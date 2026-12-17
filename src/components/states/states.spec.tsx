import { fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { messages } from '@/lib/messages.pt-BR';
import { StateConsentNeeded, StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from './index';
import { useSlowLoading } from './use-slow-loading';

describe('seis estados (critério 5)', () => {
  it('vazio: status', () => {
    render(<StateEmpty title={messages.state.empty} />);
    expect(screen.getByRole('status')).toHaveTextContent('Nada por aqui ainda.');
  });
  it('carregando: status; devagar mostra "Está demorando" e o botão chama onRetry', () => {
    const onRetry = vi.fn();
    const { rerender } = render(<StateLoading />);
    expect(screen.getByRole('status')).toHaveTextContent('Carregando…');
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<StateLoading slow onRetry={onRetry} />);
    expect(screen.getByRole('status')).toHaveTextContent('Está demorando');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
  it('erro: alert com botão de 44 pontos', () => {
    render(<StateError onRetry={() => {}} description="Falha de rede." />);
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível concluir. Tente de novo.');
    expect(screen.getByRole('alert')).toHaveTextContent('Falha de rede.');
    const b = screen.getByRole('button', { name: 'Tentar de novo' });
    expect(b.className).toContain('min-h-11');
    expect(b.className).toContain('min-w-11');
  });
  it('sem internet: status', () => {
    render(<StateOffline keepsWorking="Seus treinos salvos continuam disponíveis." />);
    expect(screen.getByRole('status')).toHaveTextContent('Você está sem internet.');
  });
  it('sem permissão: alert', () => {
    render(<StateForbidden />);
    expect(screen.getByRole('alert')).toHaveTextContent('Você não tem acesso a esta tela.');
    expect(screen.getByRole('alert')).toHaveTextContent('Fale com o administrador da equipe.');
  });
  it('autorização necessária: alert com ação', () => {
    const onGo = vi.fn();
    render(<StateConsentNeeded missing="foto" unlocks="Libera a foto." unchanged="Nada muda." onGo={onGo} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Para continuar, ative a autorização: foto.');
    fireEvent.click(screen.getByRole('button', { name: 'Ver autorização' }));
    expect(onGo).toHaveBeenCalledOnce();
  });
});

describe('StateLoading com o gancho (10 s)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('mostra "Está demorando" depois de 10 s', () => {
    function Probe() { const slow = useSlowLoading(true); return <StateLoading slow={slow} onRetry={() => {}} />; }
    render(<Probe />);
    expect(screen.getByRole('status')).not.toHaveTextContent('Está demorando');
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.getByRole('status')).toHaveTextContent('Está demorando');
  });
});
