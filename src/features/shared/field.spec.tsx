import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Field } from './field';

describe('campo de senha', () => {
  it('o botão Mostrar deixa ver a senha digitada, o Ocultar esconde de novo, e o botão não envia o formulário', () => {
    let sent = 0;
    render(
      <form onSubmit={(ev) => { ev.preventDefault(); sent += 1; }}>
        <Field id="pw" label="Senha" name="password" type="password" defaultValue="senha-de-teste-10" />
      </form>,
    );
    const input = screen.getByLabelText<HTMLInputElement>('Senha');
    expect(input.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar: Senha' }));
    expect(input.type).toBe('text');
    expect(input.value).toBe('senha-de-teste-10');
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar: Senha' }));
    expect(input.type).toBe('password');
    expect(sent).toBe(0);
  });

  it('campo que não é de senha não ganha o botão', () => {
    render(<Field id="em" label="E-mail" type="email" />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
