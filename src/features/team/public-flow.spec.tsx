import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InviteScreen } from './invite-screen';
import { ResetScreen } from './reset-screen';
import type { InviteInfo } from './public-flow';

const TOKEN = '0190a000-0000-7000-8000-000000000001.segredo-do-convite';
const docs: InviteInfo['documents'] = [
  { docKind: 'terms', version: 1, bodyPt: 'Termos de exemplo.' },
  { docKind: 'privacy', version: 1, bodyPt: 'Privacidade de exemplo.' },
];
const staff = (): InviteInfo => ({ teamName: 'Equipe Exemplo', roles: { admin: false, coach: true, athlete: false }, emailMasked: 'p***@exemplo.test', documents: docs });
const student = (): InviteInfo => ({ ...staff(), roles: { admin: false, coach: false, athlete: true } });
const at = (url: string) => window.history.replaceState(null, '', url);

let setItem: ReturnType<typeof vi.spyOn>;
beforeEach(() => { setItem = vi.spyOn(Storage.prototype, 'setItem'); });
afterEach(() => at('/'));

describe('convite: o código sai do endereço e não é gravado', () => {
  it('lê o código do fragmento (/invite#<código>), apaga o fragmento e chama a API com o código', async () => {
    at(`/invite#${TOKEN}`);
    const inspect = vi.fn(async () => { expect(window.location.hash).toBe(''); return { ok: true as const, info: staff() }; });
    render(<InviteScreen inspect={inspect} accept={vi.fn()} />);
    await screen.findByLabelText('Seu nome');
    expect(inspect).toHaveBeenCalledWith(TOKEN);
    expect(window.location.href).toBe('http://localhost:3000/invite');
  });
  it('troca /invite/<código> por /invite antes de chamar a API, e só usa o código na memória', async () => {
    at(`/invite/${TOKEN}`);
    const inspect = vi.fn(async () => { expect(window.location.pathname).toBe('/invite'); return { ok: true as const, info: staff() }; });
    render(<InviteScreen inspect={inspect} accept={vi.fn()} />);
    await screen.findByLabelText('Seu nome');
    expect(inspect).toHaveBeenCalledWith(TOKEN);
    expect(window.location.href).not.toContain('segredo');
    expect(setItem).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain('segredo');
    expect(document.body.innerHTML).not.toContain('segredo'); // treinador não vê o código nem escondido
  });
  it('ignora o ponto final da frase que o programa de e-mail pôs no link', async () => {
    at(`/invite#${TOKEN}.`);
    const inspect = vi.fn(async () => ({ ok: true as const, info: staff() }));
    render(<InviteScreen inspect={inspect} accept={vi.fn()} />);
    await screen.findByLabelText('Seu nome');
    expect(inspect).toHaveBeenCalledWith(TOKEN);
  });
  it('sem código no endereço mostra a orientação e não chama a API', async () => {
    at('/invite');
    const inspect = vi.fn();
    render(<InviteScreen inspect={inspect} accept={vi.fn()} />);
    expect(await screen.findByText(/Abra o link que você recebeu/)).toBeInTheDocument();
    expect(inspect).not.toHaveBeenCalled();
  });
  it('convite vencido, usado ou revogado: "Este link não vale mais"', async () => {
    at(`/invite/${TOKEN}`);
    render(<InviteScreen inspect={async () => ({ ok: false, reason: 'invalid' })} accept={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Este link não vale mais. Peça um novo convite ao administrador.');
  });
  it('erro: "Tentar de novo" repete a chamada com o mesmo código', async () => {
    at(`/invite/${TOKEN}`);
    const inspect = vi.fn().mockResolvedValueOnce({ ok: false, reason: 'error' }).mockResolvedValueOnce({ ok: true, info: staff() });
    render(<InviteScreen inspect={inspect} accept={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    await screen.findByLabelText('Seu nome');
    expect(inspect).toHaveBeenNthCalledWith(2, TOKEN);
  });
  it('sem internet: mostra o estado e o botão para tentar de novo', async () => {
    at(`/invite/${TOKEN}`);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<InviteScreen inspect={async () => { throw new Error('rede'); }} accept={vi.fn()} />);
    expect(await screen.findByText('Você está sem internet.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });
  it('carregando: mostra "Carregando…" até a resposta', () => {
    at(`/invite/${TOKEN}`);
    render(<InviteScreen inspect={() => new Promise(() => {})} accept={vi.fn()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Carregando…');
  });
});

describe('convite de aluno', () => {
  it('mostra "Alunos entram pelo aplicativo", o código e "Copiar código"; não mostra formulário', async () => {
    at(`/invite/${TOKEN}`);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<InviteScreen inspect={async () => ({ ok: true, info: student() })} accept={vi.fn()} />);
    expect(await screen.findByText('Alunos entram pelo aplicativo')).toBeInTheDocument();
    expect(screen.getByText(TOKEN)).toBeInTheDocument();
    expect(screen.queryByLabelText('Seu nome')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Copiar código' }));
    expect(await screen.findByText('Código copiado.')).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(TOKEN);
    expect(window.location.pathname).toBe('/invite');
  });
  it('falha ao copiar avisa a pessoa', async () => {
    at(`/invite/${TOKEN}`);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('negado')) }, configurable: true });
    render(<InviteScreen inspect={async () => ({ ok: true, info: student() })} accept={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar código' }));
    expect(await screen.findByText(/Não foi possível copiar/)).toBeInTheDocument();
  });
});

describe('convite de treinador ou administrador: formulário', () => {
  async function open(accept = vi.fn().mockResolvedValue(undefined)) {
    at(`/invite/${TOKEN}`);
    render(<InviteScreen inspect={async () => ({ ok: true, info: staff() })} accept={accept} />);
    await screen.findByLabelText('Seu nome');
    return accept;
  }
  const fill = (name = 'Pessoa Exemplo', pw = 'senha-de-teste-10', again = pw) => {
    fireEvent.change(screen.getByLabelText('Seu nome'), { target: { value: name } });
    fireEvent.change(screen.getByLabelText('Senha', { selector: '#invite-password' }), { target: { value: pw } });
    fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: again } });
  };
  it('mostra o e-mail mascarado e a equipe', async () => {
    await open();
    expect(screen.getByText('p***@exemplo.test')).toBeInTheDocument();
    expect(screen.getByText('Você foi convidado para a equipe Equipe Exemplo.')).toBeInTheDocument();
  });
  it('erros ficam ligados aos campos (aria-describedby) e nada é enviado', async () => {
    const accept = await open();
    fireEvent.change(screen.getByLabelText('Senha', { selector: '#invite-password' }), { target: { value: 'curta' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta e entrar' }));
    const name = screen.getByLabelText('Seu nome');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(document.getElementById(name.getAttribute('aria-describedby')!)).toHaveTextContent('Informe o seu nome.');
    const pw = screen.getByLabelText('Senha', { selector: '#invite-password' });
    expect(document.getElementById(pw.getAttribute('aria-describedby')!.split(' ')[0]!)).toHaveTextContent('A senha precisa ter de 10 a 128 caracteres.');
    const confirm = screen.getByLabelText('Confirmar senha');
    expect(document.getElementById(confirm.getAttribute('aria-describedby')!)).toHaveTextContent('As senhas não são iguais.');
    expect(screen.getByText('Aceite os documentos para continuar.')).toBeInTheDocument();
    expect(accept).not.toHaveBeenCalled();
  });
  it('envia o código, o nome, a senha e as versões aceitas', async () => {
    const accept = await open();
    fill();
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta e entrar' }));
    await waitFor(() => expect(accept).toHaveBeenCalledWith({
      token: TOKEN, name: 'Pessoa Exemplo', password: 'senha-de-teste-10',
      acceptedDocs: [{ docKind: 'terms', version: 1 }, { docKind: 'privacy', version: 1 }],
    }));
  });
  it('PASSWORD_WEAK aparece ao lado da senha; EMAIL_IN_USE ao lado do e-mail', async () => {
    const accept = vi.fn().mockResolvedValueOnce({ ok: false, reason: 'weak' }).mockResolvedValueOnce({ ok: false, reason: 'email_in_use' });
    await open(accept);
    fill();
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta e entrar' }));
    const pw = screen.getByLabelText('Senha', { selector: '#invite-password' });
    await waitFor(() => expect(pw).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByRole('alert')).toHaveTextContent('A senha precisa ter de 10 a 128 caracteres.');
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta e entrar' }));
    expect(await screen.findByText('Não foi possível usar este e-mail.')).toBeInTheDocument();
  });
  it('token vencido durante o envio mostra a mensagem de link inválido', async () => {
    await open(vi.fn().mockResolvedValue({ ok: false, reason: 'invalid' }));
    fill();
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta e entrar' }));
    expect(await screen.findByText('Este link não vale mais. Peça um novo convite ao administrador.')).toBeInTheDocument();
  });
});

describe('redefinição de senha', () => {
  it('sem ?token mostra o pedido de e-mail; depois de enviar mostra sempre a mesma frase', async () => {
    at('/reset');
    const request = vi.fn().mockResolvedValue({ ok: true });
    render(<ResetScreen request={request} confirm={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: 'ninguem@exemplo.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect(await screen.findByText('Se o e-mail estiver cadastrado, enviamos um link.')).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('ninguem@exemplo.test');
  });
  it('e-mail vazio mostra o erro no campo e não envia', async () => {
    at('/reset');
    const request = vi.fn();
    render(<ResetScreen request={request} confirm={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Enviar link' }));
    const input = screen.getByLabelText('E-mail');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(document.getElementById(input.getAttribute('aria-describedby')!)).toHaveTextContent('Preencha este campo.');
    expect(request).not.toHaveBeenCalled();
  });
  it('lê o código do fragmento (/reset#<código>) e apaga o fragmento', async () => {
    at('/reset#abc.def');
    const confirm = vi.fn(async () => { expect(window.location.hash).toBe(''); return { ok: true as const }; });
    render(<ResetScreen request={vi.fn()} confirm={confirm} />);
    fireEvent.change(await screen.findByLabelText('Nova senha'), { target: { value: 'outra-senha-10' } });
    fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: 'outra-senha-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith('abc.def', 'outra-senha-10'));
  });
  it('com ?token tira o código do endereço e mostra a nova senha; sucesso mostra o login', async () => {
    at('/reset?token=abc.def');
    const confirm = vi.fn(async () => { expect(window.location.search).toBe(''); return { ok: true as const }; });
    render(<ResetScreen request={vi.fn()} confirm={confirm} />);
    fireEvent.change(await screen.findByLabelText('Nova senha'), { target: { value: 'outra-senha-10' } });
    fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: 'outra-senha-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByText('Senha alterada. Entre com a nova senha.')).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledWith('abc.def', 'outra-senha-10');
    expect(window.location.href).not.toContain('abc.def');
    expect(setItem).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Ir para o login' })).toHaveAttribute('href', '/login');
  });
  it('link vencido: mostra a mensagem e deixa pedir um novo', async () => {
    at('/reset?token=abc.def');
    render(<ResetScreen request={vi.fn()} confirm={async () => ({ ok: false, reason: 'invalid' })} />);
    fireEvent.change(await screen.findByLabelText('Nova senha'), { target: { value: 'outra-senha-10' } });
    fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: 'outra-senha-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Este link não vale mais. Peça um novo.');
    fireEvent.click(screen.getByRole('button', { name: 'Pedir novo link' }));
    expect(await screen.findByLabelText('E-mail')).toBeInTheDocument();
  });
  it('senha fraca aparece ao lado do campo; senhas diferentes não chamam a API', async () => {
    at('/reset?token=abc.def');
    const confirm = vi.fn().mockResolvedValue({ ok: false, reason: 'weak' });
    render(<ResetScreen request={vi.fn()} confirm={confirm} />);
    const pw = await screen.findByLabelText('Nova senha');
    fireEvent.change(pw, { target: { value: 'outra-senha-10' } });
    fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: 'diferente-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(screen.getByText('As senhas não são iguais.')).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Confirmar senha'), { target: { value: 'outra-senha-10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    await waitFor(() => expect(pw).toHaveAttribute('aria-invalid', 'true'));
  });
});
