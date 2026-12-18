import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { CohortDetail } from './cohort-detail';
import { CohortList } from './cohort-list';
import { apiError, athlete, B, cohort, COHORT_ID, ID, page } from './test-fixtures';

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {});
  server.use(http.get(`${B}/athletes`, () => page([athlete(1), athlete(2), athlete(3)])));
});

describe('lista de turmas', () => {
  it('treinador vê as turmas com o total de alunos e o botão "Nova turma"; administrador não vê o botão', async () => {
    server.use(http.get(`${B}/cohorts`, () => page([cohort(1, { memberCount: 1, members: [] }), cohort(2)])));
    const a = render(<CohortList canEdit />);
    expect(await screen.findByRole('link', { name: 'Turma 2' })).toHaveAttribute('href', `/cohorts/${COHORT_ID(2)}`);
    expect(screen.getByText('1 aluno')).toBeInTheDocument();
    expect(screen.getByText('2 alunos')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nova turma' })).toBeInTheDocument();
    a.unmount();
    render(<CohortList canEdit={false} />);
    await screen.findByRole('link', { name: 'Turma 2' });
    expect(screen.queryByRole('button', { name: 'Nova turma' })).toBeNull();
  });
  it('"Mostrar turmas arquivadas" pede archived=true', async () => {
    const seen: (string | null)[] = [];
    server.use(http.get(`${B}/cohorts`, ({ request }) => { seen.push(new URL(request.url).searchParams.get('archived')); return page([]); }));
    render(<CohortList canEdit />);
    await screen.findByText('Nenhuma turma encontrada.');
    fireEvent.click(screen.getByLabelText('Mostrar turmas arquivadas'));
    await waitFor(() => expect(seen).toEqual(['false', 'true']));
  });
  it('cria a turma com o nome e os alunos marcados e recarrega a lista', async () => {
    let created: unknown = null;
    let reads = 0;
    server.use(
      http.get(`${B}/cohorts`, () => { reads += 1; return page([]); }),
      http.post(`${B}/cohorts`, async ({ request }) => { created = await request.json(); return HttpResponse.json(cohort(3), { status: 201 }); }),
    );
    render(<CohortList canEdit />);
    await screen.findByText('Nenhuma turma encontrada.');
    fireEvent.click(screen.getByRole('button', { name: 'Nova turma' }));
    fireEvent.change(await screen.findByLabelText('Nome da turma'), { target: { value: ' Turma nova ' } });
    fireEvent.click(await screen.findByLabelText('Aluno Dois Exemplo'));
    fireEvent.click(screen.getByRole('button', { name: 'Criar turma' }));
    expect(await screen.findByText('Turma criada.')).toBeInTheDocument();
    expect(created).toEqual({ name: 'Turma nova', athleteIds: [ID(41)] });
    await waitFor(() => expect(reads).toBe(2));
  });
  it('nome vazio não envia; nome repetido mostra o erro no campo', async () => {
    let posts = 0;
    server.use(http.get(`${B}/cohorts`, () => page([])), http.post(`${B}/cohorts`, () => { posts += 1; return apiError('CONFLICT', 409); }));
    render(<CohortList canEdit />);
    fireEvent.click(await screen.findByRole('button', { name: 'Nova turma' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Criar turma' }));
    expect(await screen.findByText('Informe o nome da turma.')).toBeInTheDocument();
    expect(posts).toBe(0);
    fireEvent.change(screen.getByLabelText('Nome da turma'), { target: { value: 'Turma 1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar turma' }));
    expect(await screen.findByText('Já existe uma turma ativa com este nome.')).toBeInTheDocument();
    expect(screen.getByLabelText('Nome da turma')).toHaveAccessibleDescription('Já existe uma turma ativa com este nome.');
  });
});

describe('turma: alunos de outros treinadores', () => {
  const open = async (c: Record<string, unknown>, canEdit = true) => {
    server.use(http.get(`${B}/cohorts`, () => page([c])));
    render(<CohortDetail id={c.id as string} canEdit={canEdit} />);
    await screen.findByRole('heading', { level: 1 });
  };
  it('com 3 no total e 2 visíveis, diz que 1 aluno é de outro treinador e continua na turma', async () => {
    await open(cohort(1, { memberCount: 3 }));
    expect(screen.getByText('1 aluno é de outro treinador e continua na turma. Você não vê o nome dele.')).toBeInTheDocument();
    expect(screen.getByText('3 alunos')).toBeInTheDocument();
    expect(screen.getByText('Aluno Um Exemplo', { selector: 'li' })).toBeInTheDocument();
  });
  it('no plural diz quantos são', async () => {
    await open(cohort(1, { memberCount: 5 }));
    expect(screen.getByText('3 alunos são de outros treinadores e continuam na turma. Você não vê o nome deles.')).toBeInTheDocument();
  });
  it('com todos visíveis não mostra o aviso', async () => {
    await open(cohort(1, { memberCount: 2 }));
    expect(screen.queryByText(/continua(m)? na turma\. Você não vê/)).toBeNull();
  });
  it('salvar os alunos manda só quem aparece na tela; os de outros treinadores não entram na lista', async () => {
    let sent: unknown = null;
    server.use(http.put(`${B}/cohorts/${COHORT_ID(1)}/members`, async ({ request }) => { sent = await request.json(); return HttpResponse.json(cohort(1, { memberCount: 3, members: [{ athleteId: ID(40), name: 'Aluno Um Exemplo' }] })); }));
    await open(cohort(1, { memberCount: 3 }));
    fireEvent.click(await screen.findByLabelText('Aluno Dois Exemplo')); // desmarca
    fireEvent.click(screen.getByLabelText('Aluno 3 Exemplo')); // marca
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alunos' }));
    expect(await screen.findByText('Alunos salvos.')).toBeInTheDocument();
    expect(sent).toEqual({ athleteIds: [ID(40), ID(42)] });
    expect(screen.getByText('2 alunos são de outros treinadores e continuam na turma. Você não vê o nome deles.')).toBeInTheDocument();
  });
  it('o administrador só lê: sem renomear, sem escolher alunos e sem arquivar', async () => {
    await open(cohort(1), false);
    expect(screen.queryByRole('button', { name: 'Arquivar turma' })).toBeNull();
    expect(screen.queryByLabelText('Nome da turma')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar alunos' })).toBeNull();
  });
});

describe('turma: renomear e arquivar', () => {
  it('renomear envia PATCH; nome repetido mostra o erro; sem mudança diz "Nada para salvar."', async () => {
    let n = 0;
    server.use(http.patch(`${B}/cohorts/${COHORT_ID(1)}`, () => (n++ === 0 ? apiError('CONFLICT', 409) : HttpResponse.json(cohort(1, { name: 'Outro nome' })))));
    server.use(http.get(`${B}/cohorts`, () => page([cohort(1)])));
    render(<CohortDetail id={COHORT_ID(1)} canEdit />);
    const field = await screen.findByLabelText('Nome da turma');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nome' }));
    expect(await screen.findByText('Nada para salvar.')).toBeInTheDocument();
    fireEvent.change(field, { target: { value: 'Turma 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nome' }));
    expect(await screen.findByText('Já existe uma turma ativa com este nome.')).toBeInTheDocument();
    fireEvent.change(field, { target: { value: 'Outro nome' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nome' }));
    expect(await screen.findByText('Nome salvo.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Outro nome');
  });
  it('arquivar pede confirmação, diz o efeito e só então envia o DELETE', async () => {
    let deletes = 0;
    server.use(http.delete(`${B}/cohorts/${COHORT_ID(1)}`, () => { deletes += 1; return new HttpResponse(null, { status: 204 }); }));
    server.use(http.get(`${B}/cohorts`, () => page([cohort(1)])));
    render(<CohortDetail id={COHORT_ID(1)} canEdit />);
    fireEvent.click(await screen.findByRole('button', { name: 'Arquivar turma' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Arquivar turma' });
    expect(dialog).toHaveTextContent('Arquivar a turma "Turma 1"?');
    expect(dialog).toHaveTextContent('Não há ação para reativar a turma.');
    expect(deletes).toBe(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(deletes).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar turma' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar arquivamento' }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/cohorts'));
    expect(deletes).toBe(1);
  });
  it('arquivar com erro mostra a mensagem e não sai da tela', async () => {
    server.use(http.delete(`${B}/cohorts/${COHORT_ID(1)}`, () => apiError('NOT_FOUND', 404)), http.get(`${B}/cohorts`, () => page([cohort(1)])));
    render(<CohortDetail id={COHORT_ID(1)} canEdit />);
    fireEvent.click(await screen.findByRole('button', { name: 'Arquivar turma' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar arquivamento' }));
    expect(await screen.findByText('A turma ou algum aluno escolhido não está mais disponível. Atualize a tela e tente de novo.')).toBeInTheDocument();
    expect(goTo).not.toHaveBeenCalled();
  });
  it('turma arquivada abre só para leitura', async () => {
    server.use(http.get(`${B}/cohorts`, ({ request }) => (new URL(request.url).searchParams.get('archived') === 'true' ? page([cohort(1, { archivedAt: '2026-12-01T12:00:00.000Z' })]) : page([]))));
    render(<CohortDetail id={COHORT_ID(1)} canEdit />);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('(Arquivada)');
    expect(screen.queryByRole('button', { name: 'Arquivar turma' })).toBeNull();
  });
});
