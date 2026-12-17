import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nav } from '@/features/auth';
import { server } from '@/test/msw';
import { EMPTY_FILTERS } from './filters';
import { NewExercise } from './new-exercise';
import { apiError, B, detail, META } from './test-fixtures';

let goTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  goTo = vi.spyOn(nav, 'goTo').mockImplementation(() => {});
  server.use(http.get(`${B}/catalog/meta`, () => HttpResponse.json(META)));
});

const save = () => screen.getByRole('button', { name: 'Salvar' });
async function fillValid() {
  render(<NewExercise copyId={null} filters={EMPTY_FILTERS} />);
  fireEvent.change(await screen.findByLabelText('Nome'), { target: { value: 'Remada Exemplo' } });
  fireEvent.change(screen.getByLabelText('Padrão de movimento'), { target: { value: 'squat' } });
  fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'strength' } });
}

describe('formulário de exercício', () => {
  it('oferece as 8 regiões em português e mantém Salvar desligado enquanto nenhuma estiver marcada', async () => {
    await fillValid();
    const group = screen.getByRole('group', { name: 'Regiões do corpo que o movimento carrega' });
    for (const r of ['Pescoço', 'Ombro', 'Cotovelo e punho', 'Parte alta das costas', 'Lombar', 'Quadril', 'Joelho', 'Tornozelo e pé']) expect(group).toHaveTextContent(r);
    expect(screen.getAllByRole('checkbox', { name: /^(Pescoço|Ombro|Cotovelo e punho|Parte alta das costas|Lombar|Quadril|Joelho|Tornozelo e pé)$/ })).toHaveLength(8);
    expect(screen.getByText(/Marque todas as regiões que o movimento carrega\. Na dúvida, marque; o sistema bloqueia o exercício para quem tem lesão nessas regiões\./)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Marque ao menos uma região. Sem região, o exercício fica de fora do plano de quem tem lesão.');
    expect(save()).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Joelho' }));
    expect(save()).toBeEnabled();
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Joelho' }));
    expect(save()).toBeDisabled();
  });
  it('mostra a prévia da consulta de vídeo a partir do nome e depois do texto digitado', async () => {
    await fillValid();
    expect(screen.getByText('Prévia da consulta: remada exemplo execucao')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Consulta de vídeo'), { target: { value: 'Remada Ação' } });
    expect(screen.getByText('Prévia da consulta: remada acao execucao')).toBeInTheDocument();
  });
  it('cria o exercício, envia só o que foi digitado e vai para o detalhe com o id que a API devolveu', async () => {
    let sent: unknown;
    server.use(http.post(`${B}/catalog/exercises`, async ({ request }) => { sent = await request.json(); return HttpResponse.json(detail(7), { status: 201 }); }));
    await fillValid();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Joelho' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Barra' }));
    fireEvent.click(save());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith('/catalog/0190a000-0000-7000-8000-00000000f007'));
    expect(sent).toEqual({ namePt: 'Remada Exemplo', patternCode: 'squat', kind: 'strength', stressRegions: ['knee'], highImpact: false, isTechnique: false, equipment: ['barbell'] });
  });
  it('nome repetido e consulta inválida aparecem ao lado do campo e nada navega', async () => {
    let code = 'EXERCISE_NAME_TAKEN';
    server.use(http.post(`${B}/catalog/exercises`, () => apiError(code, code === 'EXERCISE_NAME_TAKEN' ? 409 : 422)));
    await fillValid();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ombro' }));
    fireEvent.click(save());
    const name = screen.getByLabelText('Nome');
    await waitFor(() => expect(name).toHaveAccessibleDescription('Já existe um exercício com este nome.'));
    expect(name).toBeInvalid();
    code = 'VIDEO_QUERY_INVALID';
    fireEvent.change(screen.getByLabelText('Consulta de vídeo'), { target: { value: 'ruim & ruim' } });
    fireEvent.click(save());
    const video = screen.getByLabelText('Consulta de vídeo');
    await waitFor(() => expect(video).toBeInvalid());
    expect(video).toHaveAccessibleDescription(expect.stringContaining('deve ter só letras sem acento'));
    expect(goTo).not.toHaveBeenCalled();
  });
  it('VALIDATION_FAILED aparece ao lado do campo de regiões', async () => {
    server.use(http.post(`${B}/catalog/exercises`, () => apiError('VALIDATION_FAILED', 400)));
    await fillValid();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ombro' }));
    fireEvent.click(save());
    const group = screen.getByRole('group', { name: 'Regiões do corpo que o movimento carrega' });
    expect(await screen.findByText('Alguns dados estão inválidos. Confira os campos.')).toBeInTheDocument();
    expect(group).toContainElement(screen.getByText('Alguns dados estão inválidos. Confira os campos.'));
  });
  it('cópia: traz os campos do exercício com o nome acrescido de " (equipe)" e cabe nos 80 caracteres', async () => {
    const long = 'A'.repeat(80);
    server.use(http.get(`${B}/catalog/exercises/0190a000-0000-7000-8000-00000000f001`, () => HttpResponse.json(detail(1, { namePt: long, scope: 'base', stressRegions: ['hip', 'knee'], equipment: ['barbell'] }))));
    render(<NewExercise copyId="0190a000-0000-7000-8000-00000000f001" filters={EMPTY_FILTERS} />);
    const name = (await screen.findByLabelText('Nome')) as HTMLInputElement;
    expect(name.value).toBe(`${'A'.repeat(71)} (equipe)`);
    expect(name.value).toHaveLength(80);
    expect(screen.getByRole('checkbox', { name: 'Quadril' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Joelho' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Barra' })).toBeChecked();
    expect(save()).toBeEnabled();
  });
});
