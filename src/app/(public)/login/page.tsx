import { loginAction } from './actions';
import { LoginForm } from '@/features/auth';
import { messages } from '@/lib/messages.pt-BR';

const NOTICES: Record<string, string> = { revogada: messages.login.revoked, expirada: messages.login.expired };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ motivo?: string | string[] }> }) {
  const { motivo } = await searchParams;
  const notice = typeof motivo === 'string' ? NOTICES[motivo] : undefined;
  return (
    <main id="conteudo" className="mx-auto w-full max-w-sm p-4 sm:p-6">
      <h1 className="mb-6 text-2xl font-semibold">{messages.login.title}</h1>
      <LoginForm loginAction={loginAction} notice={notice} />
      <p className="mt-4 text-sm"><a href="/reset" className="inline-flex min-h-11 min-w-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.reset.forgot}</a></p>
      <footer className="mt-8 border-t border-gray-300 pt-4 text-sm">
        <a href="/privacy/notice" className="inline-flex min-h-11 min-w-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{messages.login.privacyNotice}</a>
      </footer>
    </main>
  );
}
