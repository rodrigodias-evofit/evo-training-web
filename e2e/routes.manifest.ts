import { globSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

// HIST-ET-028: lista das telas da web, descoberta pelos arquivos `src/app/**/page.tsx` (cada um dá uma rota).
// Rota dinâmica usa um id do servidor falso (e2e/mock-api.mjs e partes). Tela nova com parâmetro sem id aqui reprova o teste.

export type Who = 'coach' | 'admin' | 'public';
export interface RouteCase { pattern: string; file: string; path: string | null; who: Who }

const MOCK = 'http://127.0.0.1:4317';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const PASSWORD = 'senha-de-teste-10';
const D2 = '0190a000-0000-7000-8000-0000000000d2'; // aluno vinculado ao treinador falso
/** Endereço de cada rota dinâmica. A chave é o padrão da rota, como o Next o escreve. */
export const DYNAMIC: Record<string, string> = {
  '/athletes/[id]': `/athletes/${D2}`,
  '/athletes/[id]/album': `/athletes/${D2}/album`,
  '/athletes/[id]/meals': `/athletes/${D2}/meals`,
  '/athletes/[id]/measurements': `/athletes/${D2}/measurements`,
  '/athletes/[id]/new-week': `/athletes/${D2}/new-week`,
  '/athletes/[id]/profile': `/athletes/${D2}/profile`,
  '/athletes/[id]/sessions': `/athletes/${D2}/sessions`,
  '/athletes/[id]/sessions/[sessionId]': `/athletes/${D2}/sessions/0190a000-0000-7000-8000-00000000a001`, // e2e/s4-mock.mjs
  '/catalog/[id]': '/catalog/0190a000-0000-7000-8000-00000000f001', // e2e/catalog-mock.mjs
  '/cohorts/[cohortId]': '/cohorts/0190a000-0000-7000-8000-c0c000000001', // e2e/wods-mock.mjs
  '/weeks/[versionId]': '/weeks/0190a000-0000-7000-8000-0000000e0001', // e2e/week-review-mock.mjs (rascunho)
  '/weeks/[versionId]/review': '/weeks/0190a000-0000-7000-8000-0000000e0001',
  '/weeks/[versionId]/approve': '/weeks/0190a000-0000-7000-8000-0000000b0004', // e2e/weeks-mock.mjs (avisos abertos)
  '/wods/[wodId]': '/wods/0190a000-0000-7000-8000-b0d000000002', // rascunho
  '/wods/[wodId]/board': '/wods/0190a000-0000-7000-8000-b0d000000001', // publicado
};
/** Telas só do administrador. */
const ADMIN = [/^\/team(\/|$)/, /^\/audit$/];

/** `src/app/(app)/athletes/[id]/page.tsx` vira `/athletes/[id]`; grupos entre parênteses somem. */
export function patternOf(file: string): string {
  const parts = file.replace(/\\/g, '/').replace(/^src\/app\/?/, '').replace(/\/?page\.tsx$/, '').split('/').filter((s) => s && !/^\(.+\)$/.test(s));
  return `/${parts.join('/')}`;
}

export function discoverRoutes(): RouteCase[] {
  return globSync('src/app/**/page.tsx', { cwd: ROOT }).sort().map((file) => {
    const pattern = patternOf(file);
    const who: Who = file.includes('/(public)/') ? 'public' : ADMIN.some((r) => r.test(pattern)) ? 'admin' : 'coach';
    const path = pattern.includes('[') ? (DYNAMIC[pattern] ?? null) : pattern;
    return { pattern, file, path, who };
  });
}

export const routes = discoverRoutes();
const EMAIL: Record<Exclude<Who, 'public'>, string> = { coach: 'aluno@exemplo.test', admin: 'admin@exemplo.test' }; // o usuário falso "aluno@" é treinador

/** Zera o servidor falso e entra uma vez com cada papel. As telas só leem, então a sessão vale para todas. */
export async function loginStates(browser: Browser): Promise<Record<Who, Awaited<ReturnType<BrowserContext['storageState']>> | undefined>> {
  const r = await fetch(`${MOCK}/__test/reset`, { method: 'POST' });
  expect(r.ok).toBe(true);
  const out: Record<Who, Awaited<ReturnType<BrowserContext['storageState']>> | undefined> = { coach: undefined, admin: undefined, public: undefined };
  for (const who of ['coach', 'admin'] as const) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto('/login');
    await page.getByLabel('E-mail').fill(EMAIL[who]);
    await page.getByLabel('Senha', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.waitForURL(/\/athletes$/);
    out[who] = await ctx.storageState();
    await ctx.close();
  }
  return out;
}

/** Abre a rota e espera a carga: rede parada e nenhum "Carregando…" na tela. */
export async function openAndSettle(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  await expect(page.getByText('Carregando…')).toHaveCount(0);
  await expect(page.locator('h1, h2').first()).toBeVisible();
}
