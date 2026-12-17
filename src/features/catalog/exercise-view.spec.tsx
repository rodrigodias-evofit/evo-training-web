import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { server } from '@/test/msw';
import { CatalogDetail } from './catalog-detail';
import { EMPTY_FILTERS } from './filters';
import { apiError, B, detail, ID, META } from './test-fixtures';

const url = `${B}/catalog/exercises/${ID(1)}`;
beforeEach(() => { server.use(http.get(`${B}/catalog/meta`, () => HttpResponse.json(META))); });
const open = (d: ReturnType<typeof detail>) => { server.use(http.get(url, () => HttpResponse.json(d))); render(<CatalogDetail id={ID(1)} filters={{ ...EMPTY_FILTERS, q: 'agach' }} />); };

describe('exercício da plataforma', () => {
  it('não mostra ação de alterar; mostra o aviso e "Criar cópia" com o id e os filtros', async () => {
    open(detail(1, { scope: 'base' }));
    await screen.findByRole('heading', { name: 'Exercício 1' });
    for (const n of ['Editar', 'Arquivar', 'Definir substitutos']) expect(screen.queryByRole('button', { name: n })).toBeNull();
    expect(screen.getByText('Exercício da plataforma. Para mudar, crie um para a sua equipe.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Criar cópia' })).toHaveAttribute('href', `/catalog/new?q=agach&copy=${ID(1)}`);
    expect(screen.getByText('Plataforma')).toBeInTheDocument();
  });
  it('o link de volta leva à lista com a busca e os filtros', async () => {
    open(detail(1, { scope: 'base' }));
    await screen.findByRole('heading', { name: 'Exercício 1' });
    expect(screen.getByRole('link', { name: 'Voltar para a lista' })).toHaveAttribute('href', '/catalog?q=agach');
  });
});

describe('vídeo', () => {
  it('"Ver vídeo" sempre aparece, abre a busca padrão em outra aba e sem janela de origem', async () => {
    open(detail(1, { videoQuery: 'back squat execucao' }));
    const link = await screen.findByRole('link', { name: /Ver vídeo/ });
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/results?search_query=back%20squat%20execucao');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });
  it('a consulta nunca vira endereço livre', async () => {
    open(detail(1, { videoQuery: 'javascript:alert(1)//&x=1' }));
    const link = await screen.findByRole('link', { name: /Ver vídeo/ });
    expect(link.getAttribute('href')?.startsWith('https://www.youtube.com/results?search_query=')).toBe(true);
    expect(link.getAttribute('href')).not.toMatch(/[&]x=1/);
  });
});

describe('exercício da equipe', () => {
  it('mostra "Editar", "Definir substitutos" e "Arquivar"', async () => {
    open(detail(1));
    for (const n of ['Editar', 'Definir substitutos', 'Arquivar']) expect(await screen.findByRole('button', { name: n })).toBeInTheDocument();
    expect(screen.queryByText('Exercício da plataforma. Para mudar, crie um para a sua equipe.')).toBeNull();
  });
  it('edição envia só o campo mudado e a tela mostra o que a API confirmou, não o que foi digitado', async () => {
    let sent: unknown;
    server.use(http.patch(url, async ({ request }) => { sent = await request.json(); return HttpResponse.json(detail(1, { namePt: 'Nome Confirmado' })); }));
    open(detail(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    fireEvent.change(await screen.findByLabelText('Nome'), { target: { value: 'Nome Digitado' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('heading', { name: 'Nome Confirmado' })).toBeInTheDocument();
    expect(sent).toEqual({ namePt: 'Nome Digitado' });
    expect(screen.queryByText('Nome Digitado')).toBeNull();
  });
  it('edição sem mudança diz "Nada para salvar." e não chama a API', async () => {
    let calls = 0;
    server.use(http.patch(url, () => { calls += 1; return HttpResponse.json(detail(1)); }));
    open(detail(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Nada para salvar.')).toBeInTheDocument();
    expect(calls).toBe(0);
  });
  it('edição recusada mantém o texto antigo na tela e mostra o erro', async () => {
    server.use(http.patch(url, () => apiError('EXERCISE_READONLY', 403)));
    open(detail(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    fireEvent.change(await screen.findByLabelText('Nome'), { target: { value: 'Outro' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText(/Exercício da plataforma não pode ser alterado/)).toBeInTheDocument();
  });
  it('arquivar pede confirmação; só depois do 204 a tela mostra "Arquivado"', async () => {
    let archived = false;
    server.use(
      http.delete(url, () => { archived = true; return new HttpResponse(null, { status: 204 }); }),
      http.get(url, () => HttpResponse.json(detail(1, { archived }))),
    );
    render(<CatalogDetail id={ID(1)} filters={EMPTY_FILTERS} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Arquivar' }));
    expect(archived).toBe(false);
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Ele deixa de entrar em semanas novas.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(archived).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Arquivar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar arquivamento' }));
    expect(await screen.findByText('Exercício arquivado.')).toBeInTheDocument();
    expect(screen.getByText('Arquivado')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Arquivar' })).toBeNull();
  });
});

describe('substitutos', () => {
  const swap = { id: ID(2), slug: 'goblet', namePt: 'Goblet Exemplo' };
  it('lista os substitutos com o nome do equipamento', async () => {
    open({ ...detail(1), substitutes: [{ missingEquipmentCode: 'barbell', substitute: swap }] });
    expect(await screen.findByRole('link', { name: 'Goblet Exemplo' })).toHaveAttribute('href', `/catalog/${ID(2)}?q=agach`);
    expect(await screen.findByText(/Sem Barra, usar/)).toBeInTheDocument();
  });
  it('busca pelo nome, grava a lista inteira e mostra o que a API devolveu', async () => {
    let sent: unknown;
    server.use(
      http.get(`${B}/catalog/exercises`, ({ request }) => {
        const q = new URL(request.url).searchParams.get('q');
        return HttpResponse.json({ items: q ? [detail(2, { namePt: 'Goblet Exemplo', equipment: ['dumbbell'] }), detail(3, { namePt: 'Exige Barra', equipment: ['barbell'] }), detail(1)] : [], nextCursor: null });
      }),
      http.put(`${url}/substitutes`, async ({ request }) => { sent = await request.json(); return HttpResponse.json({ substitutes: [{ missingEquipmentCode: 'barbell', substitute: swap }] }); }),
    );
    open(detail(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Definir substitutos' }));
    fireEvent.change(await screen.findByLabelText('Buscar substituto para a falta de Barra'), { target: { value: 'gob' } });
    const pick = await screen.findByRole('option', { name: 'Goblet Exemplo' });
    expect(screen.queryByRole('option', { name: 'Exige Barra' })).toBeNull(); // exige o equipamento que falta
    expect(screen.queryByRole('option', { name: 'Exercício 1' })).toBeNull(); // o próprio exercício
    fireEvent.change(screen.getByLabelText('Substituto para a falta de Barra'), { target: { value: (pick as HTMLOptionElement).value } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar substitutos' }));
    expect(await screen.findByText('Substitutos salvos.')).toBeInTheDocument();
    expect(sent).toEqual({ substitutes: [{ missingEquipmentCode: 'barbell', substituteId: ID(2) }] });
    expect(screen.getByRole('link', { name: 'Goblet Exemplo' })).toBeInTheDocument();
  });
  it('SUBSTITUTE_INVALID aparece ao lado da linha com o motivo', async () => {
    server.use(http.put(`${url}/substitutes`, () => apiError('SUBSTITUTE_INVALID', 422, [{ index: 0, reason: 'requires_missing' }])));
    open({ ...detail(1), substitutes: [{ missingEquipmentCode: 'barbell', substitute: swap }] });
    fireEvent.click(await screen.findByRole('button', { name: 'Definir substitutos' }));
    const select = await screen.findByLabelText('Substituto para a falta de Barra');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar substitutos' }));
    await waitFor(() => expect(select).toBeInvalid());
    expect(select).toHaveAccessibleDescription('Este substituto não serve para o equipamento ausente. Este substituto exige o equipamento que falta.');
  });
});
