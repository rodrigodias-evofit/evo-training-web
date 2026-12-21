import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { AthleteProfile } from './index';

const B = 'http://localhost:3000/bff';
const ID = '0190a000-0000-7000-8000-0000000000d2';
const SQUAT = '0190a000-0000-7000-8000-0000000000f1';
const SENTINEL = 'NOTA-SENTINELA-DE-TESTE';
const CONSENT_TEXT = 'Sem a autorização do aluno, o sistema não mostra nem guarda lesão. Confirme as restrições direto com o aluno.';
const err = (code: string, status: number, details: unknown[] = []) => HttpResponse.json({ error: { code, message: 'x', details, requestId: 'r', retryAfterSec: null } }, { status });
const profile = (over: Record<string, unknown> = {}) => ({
  athleteId: ID, goal: 'strength', level: 'beginner', daysPerWeek: 3, minutesPerSession: 60, showOnBoard: false, equipment: ['barbell'],
  complete: true, missing: [], bodyweightOnly: false, ...over,
});
const meta = () => ({
  methodVersion: '1', equipment: [{ code: 'barbell', namePt: 'Barra' }, { code: 'dumbbell', namePt: 'Halteres' }, { code: 'band', namePt: 'Faixa elástica' }],
  patterns: [{ code: 'squat', namePt: 'Agachar' }, { code: 'push', namePt: 'Empurrar' }], formats: [], conversions: { lbToKg: [], runEquivalents: [], rpePct: [], duToSu: 2 }, intents: [],
});
const injury = (over: Record<string, unknown> = {}) => ({ id: '0190a000-0000-7000-8000-0000000000a9', region: 'knee', patternCode: 'squat', note: SENTINEL, status: 'active', startedOn: '2026-12-01', closedOn: null, recordedBy: 'x', ...over });
const exercise = { id: SQUAT, slug: 'agachamento-livre', namePt: 'Agachamento livre', patternCode: 'squat', kind: 'strength', isTechnique: false, highImpact: false, stressRegions: ['knee'], videoQuery: 'x', equipment: [], scope: 'base', archived: false };

/** Respostas padrão; cada teste troca as que importam. */
function serveAll(over: { profile?: () => Response; marks?: () => Response; injuries?: () => Response } = {}) {
  server.use(
    http.get(`${B}/catalog/meta`, () => HttpResponse.json(meta())),
    http.get(`${B}/athletes/${ID}/profile`, over.profile ?? (() => HttpResponse.json(profile()))),
    http.get(`${B}/athletes/${ID}/marks`, over.marks ?? (() => HttpResponse.json({ marks: [] }))),
    http.get(`${B}/athletes/${ID}/injuries`, over.injuries ?? (() => HttpResponse.json({ injuries: [], hiddenByConsent: false }))),
    http.get(`${B}/catalog/exercises`, () => HttpResponse.json({ items: [exercise], nextCursor: null })),
  );
}
const section = (name: string) => screen.getByRole('region', { name });
let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

// Cada seção passa pelos seis estados: vazio, carregando, erro, sem internet, sem permissão e autorização recusada ou revogada.
const sections = [
  { name: 'Marcas de 1RM', url: `${B}/athletes/${ID}/marks`, key: 'marks' as const, ok: () => HttpResponse.json({ marks: [{ exerciseId: SQUAT, exerciseNamePt: 'Agachamento livre', oneRmKg: 100, measuredOn: '2026-12-01', source: 'tested' }] }),
    ready: () => within(section('Marcas de 1RM')).findByText('Agachamento livre'), empty: { body: () => HttpResponse.json({ marks: [] }), text: 'Nenhuma marca registrada.' } },
  { name: 'Lesões', url: `${B}/athletes/${ID}/injuries`, key: 'injuries' as const, ok: () => HttpResponse.json({ injuries: [injury()], hiddenByConsent: false }),
    ready: () => within(section('Lesões')).findByText(SENTINEL), empty: { body: () => HttpResponse.json({ injuries: [], hiddenByConsent: false }), text: 'Nenhuma lesão registrada.' } },
  { name: 'Ficha', url: `${B}/athletes/${ID}/profile`, key: 'profile' as const, ok: () => HttpResponse.json(profile()),
    ready: () => within(section('Ficha')).findByLabelText('Objetivo'), empty: { body: () => HttpResponse.json(profile({ goal: null, level: null, daysPerWeek: null, minutesPerSession: null, equipment: [], complete: false, bodyweightOnly: true, missing: ['goal', 'level', 'daysPerWeek', 'minutesPerSession'] })), text: 'Ficha incompleta: falta objetivo, nível, dias por semana, minutos por treino.' } },
];

describe.each(sections)('$name: seis estados', (s) => {
  const ui = <AthleteProfile athleteId={ID} isCoach />;
  it('carregando: mostra "Carregando…" e depois o conteúdo', async () => {
    serveAll({ [s.key]: s.ok });
    render(ui);
    expect(within(section(s.name)).getByRole('status')).toHaveTextContent('Carregando…');
    expect(await s.ready()).toBeInTheDocument();
  });
  it('vazio', async () => {
    serveAll({ [s.key]: s.empty.body });
    render(ui);
    expect(await within(section(s.name)).findByText(s.empty.text)).toBeInTheDocument();
  });
  it('erro: 500 mostra o alerta e "Tentar de novo" carrega a seção', async () => {
    let n = 0;
    serveAll({ [s.key]: () => (n++ === 0 ? err('INTERNAL', 500) : s.ok()) });
    render(ui);
    const sec = section(s.name);
    expect(await within(sec).findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    fireEvent.click(within(sec).getByRole('button', { name: 'Tentar de novo' }));
    expect(await s.ready()).toBeInTheDocument();
  });
  it('sem internet', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    serveAll({ [s.key]: () => HttpResponse.error() });
    render(ui);
    expect(await within(section(s.name)).findByText('Você está sem internet.')).toBeInTheDocument();
  });
  it('sem permissão: 403 FORBIDDEN mostra "sem permissão" e nada do conteúdo', async () => {
    serveAll({ [s.key]: () => err('FORBIDDEN', 403) });
    render(ui);
    expect(await within(section(s.name)).findByText('Sem permissão para ver esta seção.')).toBeInTheDocument();
  });
  it('sessão revogada leva ao login', async () => {
    serveAll({ [s.key]: () => err('AUTH_SESSION_REVOKED', 401) });
    render(ui);
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada'));
  });
});

describe('Ficha', () => {
  it('administrador só vê: campos desabilitados e sem botão de salvar', async () => {
    serveAll();
    render(<AthleteProfile athleteId={ID} isCoach={false} />);
    const sec = section('Ficha');
    expect(await within(sec).findByLabelText('Objetivo')).toBeDisabled();
    expect(within(sec).getByLabelText('Dias por semana')).toBeDisabled();
    expect(within(sec).getByRole('checkbox', { name: 'Barra' })).toBeDisabled();
    expect(within(sec).queryByRole('button', { name: 'Salvar ficha' })).toBeNull();
    expect(within(sec).getByText('Somente leitura: só o treinador do aluno altera a ficha.')).toBeInTheDocument();
  });
  it('administrador: marcas e lesões mostram "sem permissão" e nenhum pedido é feito', async () => {
    let asked = 0;
    serveAll();
    server.use(http.get(`${B}/athletes/${ID}/marks`, () => { asked += 1; return HttpResponse.json({ marks: [] }); }), http.get(`${B}/athletes/${ID}/injuries`, () => { asked += 1; return HttpResponse.json({ injuries: [], hiddenByConsent: false }); }));
    render(<AthleteProfile athleteId={ID} isCoach={false} />);
    expect(await within(section('Marcas de 1RM')).findByText('Sem permissão para ver esta seção.')).toBeInTheDocument();
    expect(within(section('Lesões')).getByText('Sem permissão para ver esta seção.')).toBeInTheDocument();
    expect(asked).toBe(0);
  });
  it('mostra as 17 caixas do catálogo (aqui 3), o texto de peso do corpo e o aviso de ficha incompleta', async () => {
    serveAll({ profile: () => HttpResponse.json(profile({ level: null, complete: false, missing: ['level'] })) });
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Ficha');
    expect(await within(sec).findByText('Ficha incompleta: falta nível.')).toBeInTheDocument();
    expect(within(sec).getAllByRole('checkbox')).toHaveLength(3);
    expect(within(sec).getByText('O aluno pode atualizar esta lista no app. Se nenhum item estiver marcado, o sistema usa só o peso do corpo.')).toBeInTheDocument();
  });
  it('salva a ficha, troca a lista de equipamento e mostra o que a API confirmou', async () => {
    let put: unknown = null;
    serveAll();
    server.use(http.put(`${B}/athletes/${ID}/profile`, async ({ request }) => {
      put = await request.json();
      return HttpResponse.json(profile({ ...(put as object), complete: true }));
    }));
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Ficha');
    fireEvent.change(await within(sec).findByLabelText('Dias por semana'), { target: { value: '5' } });
    fireEvent.click(within(sec).getByRole('checkbox', { name: 'Halteres' }));
    fireEvent.click(within(sec).getByRole('button', { name: 'Salvar ficha' }));
    expect(await within(sec).findByText('Ficha salva.')).toBeInTheDocument();
    expect(put).toEqual({ goal: 'strength', level: 'beginner', daysPerWeek: 5, minutesPerSession: 60, equipment: ['barbell', 'dumbbell'] });
  });
  it('dias fora de 1 a 7 e minutos fora de 20 a 180 mostram o erro no campo e não enviam', async () => {
    let sent = 0;
    serveAll();
    server.use(http.put(`${B}/athletes/${ID}/profile`, () => { sent += 1; return HttpResponse.json(profile()); }));
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Ficha');
    fireEvent.change(await within(sec).findByLabelText('Dias por semana'), { target: { value: '8' } });
    fireEvent.change(within(sec).getByLabelText('Minutos por treino'), { target: { value: '19' } });
    fireEvent.click(within(sec).getByRole('button', { name: 'Salvar ficha' }));
    expect(await within(sec).findByText('Informe um número inteiro de 1 a 7.')).toBeInTheDocument();
    expect(within(sec).getByText('Informe um número inteiro de 20 a 180.')).toBeInTheDocument();
    expect(within(sec).getByLabelText('Dias por semana')).toHaveAttribute('aria-invalid', 'true');
    expect(sent).toBe(0);
  });
  it('dois treinadores: se a ficha mudou desde que a tela abriu, nada é gravado, os valores do outro aparecem e o texto de quem editava fica', async () => {
    let reads = 0;
    let puts = 0;
    serveAll({ profile: () => HttpResponse.json(reads++ === 0 ? profile() : profile({ goal: 'hypertrophy', daysPerWeek: 6 })) });
    server.use(http.put(`${B}/athletes/${ID}/profile`, async ({ request }) => { puts += 1; return HttpResponse.json(profile({ ...(await request.json() as object) })); }));
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Ficha');
    fireEvent.change(await within(sec).findByLabelText('Minutos por treino'), { target: { value: '90' } });
    fireEvent.click(within(sec).getByRole('button', { name: 'Salvar ficha' }));
    expect(await within(sec).findByText(/Outra pessoa alterou a ficha/)).toBeInTheDocument();
    expect(within(sec).getByText(/Objetivo: Hipertrofia\. Nível: Iniciante\. Dias por semana: 6/)).toBeInTheDocument();
    expect(within(sec).getByLabelText('Minutos por treino')).toHaveValue(90);
    expect(puts).toBe(0);
    fireEvent.click(within(sec).getByRole('button', { name: 'Salvar ficha' })); // decisão consciente de substituir
    expect(await within(sec).findByText('Ficha salva.')).toBeInTheDocument();
    expect(puts).toBe(1);
  });
});

describe('Marcas de 1RM', () => {
  const pick = async () => {
    const sec = section('Marcas de 1RM');
    fireEvent.change(await within(sec).findByLabelText('Buscar exercício de força'), { target: { value: 'agach' } });
    fireEvent.click(await within(sec).findByRole('button', { name: 'Escolher Agachamento livre' }));
    return sec;
  };
  it('lista exercício, marca com vírgula, data e origem', async () => {
    serveAll({ marks: () => HttpResponse.json({ marks: [{ exerciseId: SQUAT, exerciseNamePt: 'Agachamento livre', oneRmKg: 82.5, measuredOn: '2026-12-01', source: 'estimated' }] }) });
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Marcas de 1RM');
    const table = within(await within(sec).findByRole('table', { name: 'Marcas de 1RM do aluno' }));
    expect(table.getByText('82,5 kg')).toBeInTheDocument();
    expect(table.getByText('01/12/2026')).toBeInTheDocument();
    expect(table.getByText('Estimado')).toBeInTheDocument();
  });
  it('aceita vírgula e envia número com duas casas; a busca usa só exercícios de força', async () => {
    let body: unknown = null;
    let query = '';
    serveAll();
    server.use(
      http.get(`${B}/catalog/exercises`, ({ request }) => { query = new URL(request.url).search; return HttpResponse.json({ items: [exercise], nextCursor: null }); }),
      http.put(`${B}/athletes/${ID}/marks/${SQUAT}`, async ({ request }) => { body = await request.json(); return HttpResponse.json({ exerciseId: SQUAT, exerciseNamePt: 'Agachamento livre', oneRmKg: 82.55, measuredOn: '2026-12-01', source: 'tested' }); }),
    );
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = await pick();
    expect(query).toContain('kind=strength');
    fireEvent.change(within(sec).getByLabelText('Marca em kg'), { target: { value: '82,55' } });
    fireEvent.click(within(sec).getByRole('button', { name: 'Salvar marca' }));
    expect(await within(sec).findByText('Marca salva.')).toBeInTheDocument();
    expect(body).toMatchObject({ oneRmKg: 82.55, source: 'tested' });
    expect(body).not.toHaveProperty('confirmUnusual');
  });
  it('peso com três casas, texto ou sem exercício escolhido mostra o erro no campo e não envia', async () => {
    let sent = 0;
    serveAll();
    server.use(http.put(`${B}/athletes/${ID}/marks/${SQUAT}`, () => { sent += 1; return HttpResponse.json({}); }));
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Marcas de 1RM');
    fireEvent.change(await within(sec).findByLabelText('Marca em kg'), { target: { value: '80,555' } });
    fireEvent.click(within(sec).getByRole('button', { name: 'Salvar marca' }));
    expect(await within(sec).findByText('Escolha um exercício da lista.')).toBeInTheDocument();
    expect(within(sec).getByText('Informe o peso com até duas casas decimais. Exemplo: 82,5.')).toBeInTheDocument();
    expect(within(sec).getByLabelText('Marca em kg')).toHaveAttribute('aria-invalid', 'true');
    expect(sent).toBe(0);
  });
  it('valor fora do comum (409): pede confirmação com os valores da API e reenvia a mesma marca com confirmUnusual', async () => {
    const bodies: Record<string, unknown>[] = [];
    serveAll();
    server.use(http.put(`${B}/athletes/${ID}/marks/${SQUAT}`, async ({ request }) => {
      const b = await request.json() as Record<string, unknown>;
      bodies.push(b);
      return b.confirmUnusual ? HttpResponse.json({ exerciseId: SQUAT, exerciseNamePt: 'Agachamento livre', oneRmKg: 130.01, measuredOn: '2026-12-01', source: 'tested' }) : err('MARK_CONFIRM_REQUIRED', 409, [{ oneRmKg: 130.01, previousKg: 100 }]);
    }));
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = await pick();
    fireEvent.change(within(sec).getByLabelText('Marca em kg'), { target: { value: '130,01' } });
    fireEvent.click(within(sec).getByRole('button', { name: 'Salvar marca' }));
    expect(await within(sec).findByText('Este valor está fora do comum. Confirmar?')).toBeInTheDocument();
    expect(within(sec).getByText('Novo valor: 130,01 kg. Marca anterior: 100 kg.')).toBeInTheDocument();
    expect(within(sec).queryByText('Marca salva.')).toBeNull();
    fireEvent.click(within(sec).getByRole('button', { name: 'Confirmar' }));
    expect(await within(sec).findByText('Marca salva.')).toBeInTheDocument();
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual({ ...bodies[0], confirmUnusual: true });
  });
  it('MARK_EXERCISE_INVALID aparece ao lado do campo, conforme o motivo', async () => {
    serveAll();
    server.use(http.put(`${B}/athletes/${ID}/marks/${SQUAT}`, () => err('MARK_EXERCISE_INVALID', 422, [{ reason: 'archived' }])));
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = await pick();
    fireEvent.change(within(sec).getByLabelText('Marca em kg'), { target: { value: '90' } });
    fireEvent.click(within(sec).getByRole('button', { name: 'Salvar marca' }));
    expect(await within(sec).findByText('Este exercício foi arquivado.')).toBeInTheDocument();
  });
  it('400 mostra o erro no campo do peso e 422 de data mostra o erro no campo da data', async () => {
    let n = 0;
    serveAll();
    server.use(http.put(`${B}/athletes/${ID}/marks/${SQUAT}`, () => (n++ === 0 ? err('VALIDATION_FAILED', 400) : err('VALIDATION_FAILED', 422))));
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = await pick();
    fireEvent.change(within(sec).getByLabelText('Marca em kg'), { target: { value: '0' } });
    fireEvent.click(within(sec).getByRole('button', { name: 'Salvar marca' }));
    expect(await within(sec).findByText('A API não aceitou este peso. Confira o valor.')).toBeInTheDocument();
    fireEvent.click(within(sec).getByRole('button', { name: 'Salvar marca' }));
    expect(await within(sec).findByText('A API não aceitou esta data. Ela não pode ser depois de hoje.')).toBeInTheDocument();
  });
});

describe('Lesões: dado de saúde', () => {
  const store = () => JSON.stringify([...Object.entries(localStorage), ...Object.entries(sessionStorage)]);
  it('com autorização: lista região e padrão em português, a nota só nesta página, o aviso fixo e o botão Encerrar', async () => {
    serveAll({ injuries: () => HttpResponse.json({ injuries: [injury()], hiddenByConsent: false }) });
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Lesões');
    expect(await within(sec).findByText(SENTINEL)).toBeInTheDocument();
    const table = within(within(sec).getByRole('table', { name: 'Lesões do aluno' }));
    expect(table.getByText('Joelho')).toBeInTheDocument();
    expect(table.getByText('Agachar')).toBeInTheDocument();
    expect(within(sec).getByText('O treino complementa o médico e não o substitui.')).toBeInTheDocument();
    expect(within(sec).getByRole('button', { name: 'Encerrar a lesão: Joelho' })).toBeInTheDocument();
  });
  it('sem a autorização (403 CONSENT_REQUIRED): mostra "autorização recusada ou revogada", sem lista nem formulário, sem dizer se existe lesão', async () => {
    serveAll({ injuries: () => err('CONSENT_REQUIRED', 403, [{ kinds: ['health'] }]) });
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Lesões');
    expect(await within(sec).findByText('Autorização recusada ou revogada')).toBeInTheDocument();
    expect(within(sec).getByText(CONSENT_TEXT)).toBeInTheDocument();
    expect(within(sec).queryByRole('table')).toBeNull();
    expect(within(sec).queryByRole('form')).toBeNull();
    expect(within(sec).queryByText('Nenhuma lesão registrada.')).toBeNull();
    expect(within(sec).queryByRole('button', { name: /Ativar|Revogar|Autorizar/ })).toBeNull(); // o treinador não decide pelo aluno
  });
  it('autorização revogada com a tela aberta: o próximo pedido recusado apaga a lista, o formulário e o texto digitado', async () => {
    const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'error'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'info')];
    let revoked = false;
    serveAll({ injuries: () => (revoked ? err('CONSENT_REQUIRED', 403, [{ kinds: ['health'] }]) : HttpResponse.json({ injuries: [injury()], hiddenByConsent: false })) });
    server.use(http.post(`${B}/athletes/${ID}/injuries`, () => { revoked = true; return err('CONSENT_REQUIRED', 403, [{ kinds: ['health'] }]); }));
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Lesões');
    expect(await within(sec).findByText(SENTINEL)).toBeInTheDocument();
    fireEvent.change(within(sec).getByLabelText(/Região/), { target: { value: 'hip' } });
    fireEvent.change(within(sec).getByLabelText(/Nota/), { target: { value: `${SENTINEL}-DIGITADA` } });
    fireEvent.click(within(sec).getByRole('button', { name: 'Registrar lesão' }));
    expect(await within(sec).findByText('Autorização recusada ou revogada')).toBeInTheDocument();
    expect(within(sec).getByText('A autorização do aluno foi revogada. Nada foi gravado e o que estava na tela foi apagado.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SENTINEL);
    expect(within(sec).queryByLabelText(/Nota/)).toBeNull();
    expect(store()).not.toContain(SENTINEL);
    expect(window.location.href).not.toContain(SENTINEL);
    for (const spy of logs) expect(JSON.stringify(spy.mock.calls)).not.toContain(SENTINEL);
  });
  it('encerrar com a autorização revogada também apaga a tela', async () => {
    let revoked = false;
    serveAll({ injuries: () => (revoked ? err('CONSENT_REQUIRED', 403, [{ kinds: ['health'] }]) : HttpResponse.json({ injuries: [injury()], hiddenByConsent: false })) });
    server.use(http.patch(`${B}/athletes/${ID}/injuries/:id`, () => { revoked = true; return err('CONSENT_REQUIRED', 403, [{ kinds: ['health'] }]); }));
    render(<AthleteProfile athleteId={ID} isCoach />);
    fireEvent.click(await within(section('Lesões')).findByRole('button', { name: 'Encerrar a lesão: Joelho' }));
    fireEvent.click(within(section('Lesões')).getByRole('button', { name: 'Sim, encerrar' }));
    expect(await within(section('Lesões')).findByText('Autorização recusada ou revogada')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SENTINEL);
  });
  it('registra lesão: região é obrigatória, "Outra" avisa sobre a semana manual, e o envio leva região, padrão, nota e data', async () => {
    let body: Record<string, unknown> | null = null;
    serveAll();
    server.use(http.post(`${B}/athletes/${ID}/injuries`, async ({ request }) => { body = await request.json() as Record<string, unknown>; return HttpResponse.json(injury({ region: body.region }), { status: 201 }); }));
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Lesões');
    fireEvent.click(await within(sec).findByRole('button', { name: 'Registrar lesão' }));
    expect(await within(sec).findByText('Escolha a região da lesão.')).toBeInTheDocument();
    expect(body).toBeNull();
    fireEvent.change(within(sec).getByLabelText(/Região/), { target: { value: 'other' } });
    expect(within(sec).getByText('A proposta automática de semana não será usada para este aluno; monte a semana manualmente em readaptação.')).toBeInTheDocument();
    fireEvent.change(within(sec).getByLabelText(/Padrão de movimento/), { target: { value: 'push' } });
    fireEvent.change(within(sec).getByLabelText(/Nota/), { target: { value: 'ombro estala' } });
    fireEvent.click(within(sec).getByRole('button', { name: 'Registrar lesão' }));
    expect(await within(sec).findByText('Lesão registrada.')).toBeInTheDocument();
    expect(body).toMatchObject({ region: 'other', patternCode: 'push', note: 'ombro estala' });
    expect(String(body!.startedOn)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('dois treinadores: conflito (409) explica, atualiza a lista e mantém o texto digitado', async () => {
    serveAll();
    server.use(http.post(`${B}/athletes/${ID}/injuries`, () => err('CONFLICT', 409)));
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Lesões');
    fireEvent.change(await within(sec).findByLabelText(/Região/), { target: { value: 'knee' } });
    fireEvent.change(within(sec).getByLabelText(/Nota/), { target: { value: 'texto que não pode sumir' } });
    fireEvent.click(within(sec).getByRole('button', { name: 'Registrar lesão' }));
    expect(await within(sec).findByText(/Já existe uma lesão ativa na mesma região e no mesmo padrão/)).toBeInTheDocument();
    expect(within(sec).getByLabelText(/Nota/)).toHaveValue('texto que não pode sumir');
  });
  it('encerrar uma lesão que o outro treinador já encerrou (422) avisa e atualiza a lista', async () => {
    let closed = false;
    serveAll({ injuries: () => HttpResponse.json({ injuries: [closed ? injury({ status: 'closed', closedOn: '2026-12-10' }) : injury()], hiddenByConsent: false }) });
    server.use(http.patch(`${B}/athletes/${ID}/injuries/:id`, () => { closed = true; return err('VALIDATION_FAILED', 422); }));
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Lesões');
    fireEvent.click(await within(sec).findByRole('button', { name: 'Encerrar a lesão: Joelho' }));
    expect(within(sec).getByText(/podem voltar a ter exercícios para esta região/)).toBeInTheDocument();
    fireEvent.click(within(sec).getByRole('button', { name: 'Manter ativa' }));
    fireEvent.click(within(sec).getByRole('button', { name: 'Encerrar a lesão: Joelho' }));
    fireEvent.click(within(sec).getByRole('button', { name: 'Sim, encerrar' }));
    expect(await within(sec).findByText('Esta lesão já estava encerrada. A lista foi atualizada.')).toBeInTheDocument();
    await waitFor(() => expect(within(sec).queryByRole('button', { name: /Encerrar a lesão/ })).toBeNull());
  });
  it('nenhuma mensagem de erro leva a nota da lesão', async () => {
    serveAll();
    server.use(http.post(`${B}/athletes/${ID}/injuries`, () => err('INTERNAL', 500)));
    render(<AthleteProfile athleteId={ID} isCoach />);
    const sec = section('Lesões');
    fireEvent.change(await within(sec).findByLabelText(/Região/), { target: { value: 'knee' } });
    fireEvent.change(within(sec).getByLabelText(/Nota/), { target: { value: SENTINEL } });
    fireEvent.click(within(sec).getByRole('button', { name: 'Registrar lesão' }));
    const alert = await within(sec).findByText('Não foi possível concluir. Tente de novo.');
    expect(alert.textContent).not.toContain(SENTINEL);
    expect(within(sec).getByRole('alert').textContent).not.toContain(SENTINEL);
  });
});

describe('Página', () => {
  it('não usa o atributo style e os controles têm nome acessível', async () => {
    serveAll({ injuries: () => HttpResponse.json({ injuries: [injury()], hiddenByConsent: false }) });
    const { container } = render(<AthleteProfile athleteId={ID} isCoach />);
    await within(section('Lesões')).findByText(SENTINEL);
    expect(container.querySelectorAll('[style]')).toHaveLength(0);
    for (const el of container.querySelectorAll('input, select, textarea')) {
      const labelled = (el.getAttribute('id') && container.querySelector(`label[for="${el.getAttribute('id')}"]`)) || el.closest('label');
      expect(labelled, `${el.outerHTML} sem rótulo`).toBeTruthy();
    }
    expect(screen.getByRole('link', { name: 'Voltar para o aluno' })).toHaveAttribute('href', `/athletes/${ID}`);
  });
});
