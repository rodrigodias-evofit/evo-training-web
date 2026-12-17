import { loginAction } from './actions';
import { LoginForm } from '@/features/auth/login-form';
import { messages } from '@/lib/messages.pt-BR';

export default function LoginPage() {
  return (
    <main id="conteudo" className="mx-auto w-full max-w-sm p-4 sm:p-6">
      <h1 className="mb-6 text-2xl font-semibold">{messages.login.title}</h1>
      <LoginForm loginAction={loginAction} />
    </main>
  );
}
