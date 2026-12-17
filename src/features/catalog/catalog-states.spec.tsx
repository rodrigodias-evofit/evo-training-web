import { fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { CatalogDetail } from './catalog-detail';
import { CatalogList } from './catalog-list';
import { EMPTY_FILTERS } from './filters';
import { NewExercise } from './new-exercise';
import { apiError, B, detail, exercise, ID, META } from './test-fixtures';

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {});
  server.use(http.get(`${B}/catalog/meta`, () => HttpResponse.json(META)));
});

// Cada tela passa pelos seis estados: carregando, vazio, erro, sem internet, sem permissão e autorização recusada ou revogada.
const screens = [
  { name: 'Lista do catálogo', url: `${B}/catalog/exercises`, ok: () => HttpResponse.json({ items: [exercise(1)], nextCursor: null }), ui: <CatalogList initial={EMPTY_FILTERS} />,
    ready: () => screen.findByRole('link', { name: 'Exercício 1' }), empty: { body: () => HttpResponse.json({ items: [], nextCursor: null }), text: 'Nenhum exercício encontrado.' } },
  { name: 'Exercício', url: `${B}/catalog/exercises/${ID(1)}`, ok: () => HttpResponse.json(detail(1)), ui: <CatalogDetail id={ID(1)} filters={EMPTY_FILTERS} />,
    ready: () => screen.findByRole('heading', { name: 'Exercício 1' }), empty: { body: () => apiError('NOT_FOUND', 404), text: 'Exercício não encontrado' } },
  { name: 'Cópia de exercício', url: `${B}/catalog/exercises/${ID(1)}`, ok: () => HttpResponse.json(detail(1)), ui: <NewExercise copyId={ID(1)} filters={EMPTY_FILTERS} />,
    ready: () => screen.findByDisplayValue('Exercício 1 (equipe)'), empty: null },
];

describe.each(screens)('$name: seis estados', (s) => {
  const serve = (resolver: () => Response | Promise<Response>) => server.use(http.get(s.url, resolver));
  it('carregando: mostra "Carregando…" e depois o conteúdo', async () => {
    serve(s.ok);
    render(s.ui);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Carregando…');
    expect(await s.ready()).toBeInTheDocument();
  });
  if (s.empty) {
    const e = s.empty;
    it('vazio: mostra a mensagem de vazio', async () => {
      serve(e.body);
      render(s.ui);
      expect(await screen.findByText(e.text)).toBeInTheDocument();
    });
  }
  it('erro: 500 mostra o alerta e "Tentar de novo" carrega a tela', async () => {
    let n = 0;
    serve(() => (n++ === 0 ? apiError('INTERNAL', 500) : s.ok()));
    render(s.ui);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await s.ready()).toBeInTheDocument();
  });
  it('sem internet: mostra "Você está sem internet."', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    serve(() => HttpResponse.error());
    render(s.ui);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
  });
  it('sem permissão: 403 mostra "Você não tem acesso a esta tela." e a orientação', async () => {
    serve(() => apiError('FORBIDDEN', 403));
    render(s.ui);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
    expect(screen.getByText('Fale com o administrador da equipe.')).toBeInTheDocument();
  });
  it('autorização revogada: 401 leva ao login com o motivo', async () => {
    serve(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(s.ui);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
  });
});
