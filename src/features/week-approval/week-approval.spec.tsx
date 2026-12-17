import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { ApproveDialog } from './ApproveDialog';
import { NewVersionButton } from './NewVersionButton';
import { apiError, approved, B, diff, UUID, validation, version, VERSION, violation } from './test-fixtures';

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => { goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {}); });

const W01 = violation('W01', 'O volume do deload está fora do esperado.');
const W05 = violation('W05', 'Há carga em percentual sem marca de 1RM.', { exerciseName: 'Levantamento terra' });
const R05 = violation('R05', 'Falta equipamento para este exercício.', { exerciseName: 'Agachamento costas', suggestion: 'Troque por Agachamento goblet.' });
const R12 = violation('R12', 'Há mudança da IA sem decisão.', { code: 'CHANGE_PENDING', itemId: '0190a000-0000-7000-8000-0000000b3001' });

function serve(v: Record<string, unknown> = validation(), ver: Record<string, unknown> = version(), d: Record<string, unknown> = diff()) {
  server.use(
    http.get(`${B}/week-versions/${VERSION}`, () => HttpResponse.json(ver)),
    http.post(`${B}/week-versions/${VERSION}/validate`, () => HttpResponse.json(v)),
    http.get(`${B}/week-versions/${VERSION}/diff`, () => HttpResponse.json(d)),
  );
}
const approve = () => screen.getByRole('button', { name: 'Aprovar e publicar' });
const screenReady = () => screen.findByRole('button', { name: 'Aprovar e publicar' });
const ui = (isCoach = true) => <ApproveDialog versionId={VERSION} isCoach={isCoach} />;

describe('aprovar: o botão fica bloqueado nas quatro condições', () => {
  it('sem nada aberto, "Aprovar e publicar" fica habilitado e a tela avisa que não há desfazer', async () => {
    serve();
    render(ui());
    await screenReady();
    expect(approve()).toBeEnabled();
    expect(screen.getByText('Aprovar publica a semana para o aluno agora. Não existe desfazer. Para mudar depois, crie uma nova versão.')).toBeInTheDocument();
    expect(approve()).toHaveAccessibleDescription(/Não existe desfazer/);
    expect(screen.getByText('1 subiu, 1 trocado, 3 iguais.')).toBeInTheDocument(); // resumo das mudanças
    expect(screen.getByText('Comparada com a semana anterior, de 07/12/2026.')).toBeInTheDocument();
  });

  it('1) regra de segurança aberta: lista a violação, não tem botão de ignorar e bloqueia', async () => {
    serve(validation({ errors: [R05], ok: false }));
    render(ui());
    await screenReady();
    expect(approve()).toBeDisabled();
    expect(screen.getByText('Falta equipamento para este exercício.')).toBeInTheDocument();
    expect(screen.getByText('Troque por Agachamento goblet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ignorar|aprovar assim mesmo|forçar/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Corrigir na revisão' })).toHaveAttribute('href', `/weeks/${VERSION}`);
  });

  it('2) mudança da IA sem decisão: mostra a contagem e bloqueia', async () => {
    serve(validation({ errors: [R12, { ...R12, itemId: '0190a000-0000-7000-8000-0000000b3002' }], ok: false, pendingChangeCount: 2 }));
    render(ui());
    await screenReady();
    expect(approve()).toBeDisabled();
    expect(screen.getByText('Há 2 mudanças da IA sem decisão. Confirme ou reverta cada uma.')).toBeInTheDocument();
  });

  it('3) cada aviso pede a sua caixa: só habilita quando todas estão marcadas', async () => {
    serve(validation({ warnings: [W01, W05] }));
    render(ui());
    await screenReady();
    expect(approve()).toBeDisabled();
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(2);
    fireEvent.click(boxes[0]!);
    expect(approve()).toBeDisabled(); // falta o segundo aviso
    fireEvent.click(boxes[1]!);
    expect(approve()).toBeEnabled();
    fireEvent.click(boxes[0]!); // desmarcar volta a bloquear
    expect(approve()).toBeDisabled();
  });

  it('4) a caixa das restrições só aparece quando a API pede e bloqueia até marcar; não fala de lesão', async () => {
    serve(validation({ restrictionConfirmRequired: true }));
    render(ui());
    await screenReady();
    expect(approve()).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Confirmei com o aluno as restrições dele' }));
    expect(approve()).toBeEnabled();
    expect(document.body.textContent).not.toMatch(/les(ã|a)o/i);
  });

  it('sem a exigência, não mostra a caixa das restrições', async () => {
    serve();
    render(ui());
    await screenReady();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
});

describe('aprovar: envio', () => {
  it('manda só os avisos confirmados e a caixa de restrições, com Idempotency-Key; sucesso mostra "Publicada por"', async () => {
    serve(validation({ warnings: [W01, { ...W01, dayIndex: 4 }, W05], restrictionConfirmRequired: true }));
    const sent: { body: unknown; key: string | null }[] = [];
    server.use(http.post(`${B}/week-versions/${VERSION}/approve`, async ({ request }) => { sent.push({ body: await request.json(), key: request.headers.get('idempotency-key') }); return HttpResponse.json(approved({ warningsAck: ['W01', 'W05'] })); }));
    render(ui());
    await screenReady();
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    expect(screen.getAllByRole('checkbox')).toHaveLength(3); // W01 aparece em dois dias e conta uma vez
    fireEvent.click(approve());
    expect(await screen.findByText('Semana publicada. O aluno já pode vê-la.')).toBeInTheDocument();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).toEqual({ confirmedWarnings: ['W01', 'W05'], restrictionConfirmed: true });
    expect(sent[0]!.key).toMatch(UUID);
    expect(screen.getByText(/^Publicada por Treinador Exemplo em \d{2}\/\d{2}\/\d{4} às \d{2}:\d{2}$/)).toBeInTheDocument();
    expect(screen.getByText('1 subiu, 1 trocado, 3 iguais.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar nova versão' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprovar e publicar' })).not.toBeInTheDocument();
  });

  it('clique duplo envia uma só aprovação', async () => {
    serve();
    let calls = 0;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    server.use(http.post(`${B}/week-versions/${VERSION}/approve`, async () => { calls += 1; await gate; return HttpResponse.json(approved()); }));
    render(ui());
    await screenReady();
    const button = approve();
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(calls).toBe(1));
    release();
    await screen.findByText('Semana publicada. O aluno já pode vê-la.');
    expect(calls).toBe(1);
  });

  it('falha de rede e novo toque reenviam a MESMA Idempotency-Key', async () => {
    serve();
    const keys: (string | null)[] = [];
    let n = 0;
    server.use(http.post(`${B}/week-versions/${VERSION}/approve`, ({ request }) => { keys.push(request.headers.get('idempotency-key')); return n++ === 0 ? HttpResponse.error() : HttpResponse.json(approved()); }));
    render(ui());
    await screenReady();
    fireEvent.click(approve());
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    fireEvent.click(approve());
    await screen.findByText('Semana publicada. O aluno já pode vê-la.');
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(UUID);
    expect(keys[1]).toBe(keys[0]);
  });

  it.each([
    ['WARNING_NOT_CONFIRMED', 422, [{ codes: ['W05'] }], 'Confirme os avisos antes de aprovar.'],
    ['WEEK_PENDING_CHANGES', 422, [{ itemIds: ['0190a000-0000-7000-8000-0000000b3001'] }], 'Há mudanças da IA sem decisão. Confirme ou reverta cada uma.'],
    ['RESTRICTION_CONFIRM_REQUIRED', 409, [], 'Confirme com o aluno as restrições dele para continuar.'],
    ['WEEK_GENERATING', 409, [], 'A IA ainda está montando a semana. Aguarde para aprovar.'],
  ])('a recusa %s vira texto claro e a tela lê a validação de novo', async (code, status, details, text) => {
    let reads = 0;
    server.use(
      http.get(`${B}/week-versions/${VERSION}`, () => HttpResponse.json(version())),
      http.post(`${B}/week-versions/${VERSION}/validate`, () => { reads += 1; return HttpResponse.json(validation()); }),
      http.get(`${B}/week-versions/${VERSION}/diff`, () => HttpResponse.json(diff())),
      http.post(`${B}/week-versions/${VERSION}/approve`, () => apiError(code, status, details)),
    );
    render(ui());
    await screenReady();
    fireEvent.click(approve());
    expect(await within(await screen.findByRole('alert')).findByText(text)).toBeInTheDocument();
    await waitFor(() => expect(reads).toBe(2));
  });

  it('WEEK_RULE_VIOLATION lista as violações devolvidas pela API', async () => {
    serve();
    server.use(http.post(`${B}/week-versions/${VERSION}/approve`, () => apiError('WEEK_RULE_VIOLATION', 422, [{ violations: [R05] }])));
    render(ui());
    await screenReady();
    fireEvent.click(approve());
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText('Há regras de segurança abertas. Corrija antes de aprovar.')).toBeInTheDocument();
    expect(within(alert).getByText('Falta equipamento para este exercício.')).toBeInTheDocument();
  });
});

describe('aprovar: papel e estado da versão', () => {
  it('quem não é treinador não vê nenhuma ação', async () => {
    serve();
    render(ui(false));
    expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
  it('versão publicada: banner com quem publicou e "Criar nova versão"', async () => {
    serve(validation(), version({ state: 'published', approvedByName: 'Treinador Exemplo', publishedAt: '2026-12-17T17:30:00.000Z', changeSummary: 'Resumo gravado.' }));
    render(ui());
    expect(await screen.findByText(/^Publicada por Treinador Exemplo em/)).toBeInTheDocument();
    expect(screen.getByText('Resumo gravado.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar nova versão' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprovar e publicar' })).not.toBeInTheDocument();
  });
  it('versão arquivada: banner e nenhuma ação', async () => {
    serve(validation(), version({ state: 'archived', approvedByName: 'Treinador Exemplo', publishedAt: '2026-12-10T17:30:00.000Z' }));
    render(ui());
    expect(await screen.findByText(/^Publicada por Treinador Exemplo em/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
  it('IA ainda montando: não oferece aprovar', async () => {
    serve(validation(), version({ generation: { status: 'running', failureCode: null, finishedAt: null } }));
    render(ui());
    expect(await screen.findByText('A IA ainda está montando a semana. Aguarde para aprovar.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprovar e publicar' })).not.toBeInTheDocument();
  });
});

describe('aprovar: seis estados', () => {
  const url = `${B}/week-versions/${VERSION}`;
  const give = (resolver: () => Response | Promise<Response>) => server.use(http.get(url, resolver), http.post(`${url}/validate`, () => HttpResponse.json(validation())), http.get(`${url}/diff`, () => HttpResponse.json(diff())));
  it('carregando', async () => { give(() => HttpResponse.json(version())); render(ui()); expect(screen.getAllByRole('status')[0]).toHaveTextContent('Carregando…'); await screenReady(); });
  it('vazio (versão inexistente)', async () => { give(() => apiError('NOT_FOUND', 404)); render(ui()); expect(await screen.findByText('Semana não encontrada')).toBeInTheDocument(); });
  it('erro com nova tentativa', async () => {
    let n = 0;
    give(() => (n++ === 0 ? apiError('INTERNAL', 500) : HttpResponse.json(version())));
    render(ui());
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    await screenReady();
  });
  it('sem internet', async () => { vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false); give(() => HttpResponse.error()); render(ui()); expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument(); });
  it('sem permissão', async () => { give(() => apiError('FORBIDDEN', 403)); render(ui()); expect(await screen.findByText('Você não tem acesso a esta tela.')).toBeInTheDocument(); });
  it('autorização revogada', async () => {
    give(() => apiError('AUTH_SESSION_REVOKED', 401));
    render(ui());
    expect(await screen.findByText('Sua sessão foi encerrada.')).toBeInTheDocument();
    expect(goTo).toHaveBeenCalledWith('/login/expired?motivo=revogada');
  });
  it('a validação falha: mostra o erro e "Tentar de novo" lê de novo', async () => {
    let n = 0;
    server.use(http.get(url, () => HttpResponse.json(version())), http.get(`${url}/diff`, () => HttpResponse.json(diff())), http.post(`${url}/validate`, () => (n++ === 0 ? apiError('INTERNAL', 500) : HttpResponse.json(validation()))));
    render(ui());
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    await screenReady();
  });
});

describe('nova versão', () => {
  const url = `${B}/week-versions/${VERSION}/new-version`;
  const made = () => HttpResponse.json({ weekId: '0190a000-0000-7000-8000-0000000b1003', versionId: '0190a000-0000-7000-8000-0000000b0010', versionNo: 3, revision: 1, state: 'draft' }, { status: 201 });
  it('cria o rascunho com Idempotency-Key e abre a versão nova', async () => {
    const keys: (string | null)[] = [];
    server.use(http.post(url, ({ request }) => { keys.push(request.headers.get('idempotency-key')); return made(); }));
    render(<NewVersionButton versionId={VERSION} />);
    fireEvent.click(screen.getByRole('button', { name: 'Criar nova versão' }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/weeks/0190a000-0000-7000-8000-0000000b0010'));
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(UUID);
  });
  it('clique duplo cria uma só; falha de rede reenvia a mesma chave', async () => {
    const keys: (string | null)[] = [];
    let n = 0;
    server.use(http.post(url, ({ request }) => { keys.push(request.headers.get('idempotency-key')); return n++ === 0 ? HttpResponse.error() : made(); }));
    render(<NewVersionButton versionId={VERSION} />);
    const button = screen.getByRole('button', { name: 'Criar nova versão' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByText('Não foi possível concluir. Tente de novo.')).toBeInTheDocument();
    expect(keys).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Criar nova versão' }));
    await waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
    expect(keys[1]).toBe(keys[0]);
  });
  it('já existe versão em edição: explica e leva até ela', async () => {
    server.use(http.post(url, () => apiError('WEEK_OPEN_VERSION_EXISTS', 409, [{ versionId: '0190a000-0000-7000-8000-0000000b0011', state: 'draft' }])));
    render(<NewVersionButton versionId={VERSION} />);
    fireEvent.click(screen.getByRole('button', { name: 'Criar nova versão' }));
    expect(await screen.findByText('Já existe uma versão em edição desta semana.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir a versão em edição' })).toHaveAttribute('href', '/weeks/0190a000-0000-7000-8000-0000000b0011');
  });
});
