import { fireEvent, render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AthleteHeader } from '@/features/athletes';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { ConsentsSection, ConsentsView, stateLabel } from './index';

const B = 'http://localhost:3000/bff';
const ID = '0190a000-0000-7000-8000-0000000000d2';
const KINDS = ['health', 'health_diary', 'meal_ai', 'album', 'album_coach', 'bodyfat'] as const;
const NAMES = ['Dados de saúde', 'Diário de saúde', 'Análise de refeição por IA', 'Álbum de evolução', 'Álbum para o treinador', 'Estimativa de gordura'];
const NOTE = 'Sem esta autorização o sistema não conhece lesão. Confirme as restrições direto com o aluno.';
const all = (state: 'never' | 'granted' | 'declined' | 'revoked', stale = false) => KINDS.map((kind) => ({ kind, state, stale }));
const apiError = (code: string, status: number) => HttpResponse.json({ error: { code, message: 'x', details: [], requestId: 'r', retryAfterSec: null } }, { status });
const summary = (consents: object[]) => ({ id: ID, name: 'Bruna Exemplo', email: 'bruna@exemplo.test', status: 'active', coach: { id: 'c', name: 'Treinador' }, consents });
const flags = (bodyFatEstimate = false) => http.get(`${B}/features`, () => HttpResponse.json({ realPhotoAi: false, bodyFatEstimate }));
const rows = () => within(screen.getByRole('list', { name: 'Autorizações do aluno' })).getAllByRole('listitem');

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });

describe('Autorizações do aluno: seis linhas, só estado', () => {
  it('mostra sempre as seis linhas, na ordem fixa, com o nome em português', () => {
    render(<ConsentsView consents={all('never')} />);
    expect(rows().map((r) => r.querySelector('span')?.textContent)).toEqual(NAMES);
  });
  it('etiquetas: Ativa, Recusada, Revogada, Ainda não respondeu e Texto desatualizado', () => {
    render(<ConsentsView consents={[
      { kind: 'health', state: 'granted', stale: false }, { kind: 'health_diary', state: 'declined', stale: false }, { kind: 'meal_ai', state: 'revoked', stale: false },
      { kind: 'album', state: 'never', stale: false }, { kind: 'album_coach', state: 'granted', stale: true }, { kind: 'bodyfat', state: 'granted', stale: true },
    ]} />);
    expect(rows().map((r) => within(r).getAllByText(/./)[1]?.textContent)).toEqual(['Ativa', 'Recusada', 'Revogada', 'Ainda não respondeu', 'Texto desatualizado', 'Texto desatualizado']);
  });
  it('estado ausente ou desconhecido não vira "Ainda não respondeu"', () => {
    expect(stateLabel(undefined)).toBe('Estado indisponível');
    render(<ConsentsView consents={[]} />);
    expect(screen.getAllByText('Estado indisponível')).toHaveLength(6);
  });
  it.each([['never', false], ['declined', false], ['revoked', false], ['granted', true]])('a nota da decisão L-2 aparece com saúde %s (desatualizada: %s) e não diz se há lesão', (state, stale) => {
    render(<ConsentsView consents={[{ kind: 'health', state, stale }, ...all('granted').slice(1)] as never} />);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(screen.queryByText(/tem lesão|há lesão|sem lesão|possui lesão/i)).toBeNull();
  });
  it('com saúde ativa e atual a nota não aparece', () => {
    render(<ConsentsView consents={all('granted')} />);
    expect(screen.queryByText(NOTE)).toBeNull();
  });
  it('a seção não mostra texto de autorização nem dado de saúde: só nomes e etiquetas', () => {
    const { container } = render(<ConsentsView consents={all('granted')} />);
    const text = container.textContent ?? '';
    for (const word of ['refeição:', 'kg', 'foto', 'Nota:', 'Região']) expect(text).not.toContain(word);
    expect(container.querySelectorAll('input, textarea, button, a')).toHaveLength(0); // o treinador não decide pelo aluno
  });
  it('estimativa de gordura mostra "Função ainda não disponível." quando a chave geral está desligada, e some quando a API a liga', async () => {
    server.use(flags(false));
    const { unmount } = render(<ConsentsSection athleteId={ID} consents={all('never')} />);
    expect(await screen.findByText('Função ainda não disponível.')).toBeInTheDocument();
    unmount();
    server.use(flags(true));
    render(<ConsentsSection athleteId={ID} consents={all('never')} />);
    expect(await screen.findByText('Estimativa de gordura')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText('Função ainda não disponível.')).toBeNull();
  });
  it('se a leitura das chaves falhar, as seis linhas continuam e nada é inventado', async () => {
    server.use(http.get(`${B}/features`, () => apiError('INTERNAL', 500)));
    render(<ConsentsSection athleteId={ID} consents={all('never')} />);
    expect(await screen.findAllByText('Ainda não respondeu')).toHaveLength(6);
    expect(screen.queryByText('Função ainda não disponível.')).toBeNull();
  });
});

describe('Autorizações do aluno dentro do cabeçalho: seis estados de tela', () => {
  const ui = <AthleteHeader athleteId={ID} isAdmin={false} consentsSection={ConsentsSection} />;
  const serve = (r: () => Response | Promise<Response>) => server.use(http.get(`${B}/athletes/${ID}`, r), flags());
  it('carregando e depois as seis linhas (as etiquetas são as que a API confirmou)', async () => {
    serve(() => HttpResponse.json(summary(all('revoked'))));
    render(ui);
    expect(screen.getAllByRole('status')[0]).toHaveTextContent('Carregando…');
    expect(await screen.findAllByText('Revogada')).toHaveLength(6);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });
  it('erro: 500 mostra o alerta, sem as linhas, e "Tentar de novo" carrega', async () => {
    let n = 0;
    serve(() => (n++ === 0 ? apiError('INTERNAL', 500) : HttpResponse.json(summary(all('granted')))));
    render(ui);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Autorizações do aluno' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findAllByText('Ativa')).toHaveLength(6);
  });
  it('sem internet', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    serve(() => HttpResponse.error());
    render(ui);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Autorizações do aluno' })).toBeNull();
  });
  it('sem permissão: treinador não vinculado vê "sem permissão" e nenhuma linha', async () => {
    serve(() => apiError('FORBIDDEN', 403));
    render(ui);
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Autorizações do aluno' })).toBeNull();
  });
  it('sessão revogada leva ao login', async () => {
    serve(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(ui);
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
  });
  it('autorização recusada ou revogada: as etiquetas mostram o estado e a nota aparece', async () => {
    serve(() => HttpResponse.json(summary([...all('declined').slice(0, 3), ...all('revoked').slice(3)])));
    render(ui);
    expect(await screen.findAllByText('Recusada')).toHaveLength(3);
    expect(screen.getAllByText('Revogada')).toHaveLength(3);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });
});
