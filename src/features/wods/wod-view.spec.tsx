import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { apiError, B, ID, META, WOD_ID, wod } from './test-fixtures';
import type { Wod } from './wod-draft';
import { WodView } from './wod-view';

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });

const published = wod({
  state: 'published', publishedAt: '2026-12-15T12:00:00.000Z', modality: 'trio', footerSplit: '7 por atleta', cohortName: 'Turma 1', timeCapSec: 1200,
  blocks: [{
    id: ID(80), position: 1, title: 'Bloco único', description: 'Sem pausa', movements: [{
      id: ID(70), position: 1, exerciseId: ID(1), exerciseName: 'Levantamento terra', videoQuery: 'x execucao', reps: 21, durationSec: null, distanceM: null, calories: null,
      rxText: '60 kg', scaledExerciseId: ID(2), scaledExerciseName: 'Agachamento livre', scaledText: '40 kg',
    }],
  }],
}) as unknown as Wod;

describe('WodView', () => {
  it('mostra o WOD publicado só para leitura, com Rx, escalada, divisão do trio e link para o quadro', () => {
    render(<WodView wod={published} meta={META} note="WOD publicado." />);
    expect(screen.getByText('WOD publicado.')).toBeInTheDocument();
    expect(screen.getByText('Este WOD já foi publicado e não muda. Para ajustar, duplique.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Título')).toBeNull();
    expect(screen.getByText('7 por atleta')).toBeInTheDocument();
    expect(screen.getByText('20 min')).toBeInTheDocument();
    const block = screen.getByRole('region', { name: 'Bloco único' });
    expect(within(block).getByText('Levantamento terra: 21 repetições')).toBeInTheDocument();
    expect(within(block).getByText('Rx: 60 kg')).toBeInTheDocument();
    expect(within(block).getByText('Escalada: Agachamento livre, 40 kg')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver quadro' })).toHaveAttribute('href', `/wods/${published.id}/board`);
  });
  it('duplicar cria um rascunho e abre a cópia', async () => {
    server.use(http.post(`${B}/wods/${published.id}/duplicate`, () => HttpResponse.json(wod({ id: WOD_ID(2), title: 'Treino de teste (cópia)' }), { status: 201 })));
    render(<WodView wod={published} meta={META} />);
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar como rascunho' }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(`/wods/${WOD_ID(2)}`));
  });
  it('erro ao duplicar mostra a mensagem e mantém a tela', async () => {
    server.use(http.post(`${B}/wods/${published.id}/duplicate`, () => apiError('NOT_FOUND', 404)));
    render(<WodView wod={published} meta={META} />);
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar como rascunho' }));
    expect(await screen.findByText('Não encontramos o WOD ou a turma. Atualize a tela e tente de novo.')).toBeInTheDocument();
    expect(goTo).not.toHaveBeenCalled();
  });
});
