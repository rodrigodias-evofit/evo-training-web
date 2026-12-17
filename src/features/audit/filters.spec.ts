import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUDIT_ACTIONS, filtersToSearch, parseFilters, periodProblem, periodRange } from './filters';

describe('período em dias vira intervalo no horário de Brasília', () => {
  it('um dia só: começa à meia-noite e termina (exclusivo) na meia-noite seguinte', () => {
    expect(periodRange('2026-12-10', '2026-12-10')).toEqual({ from: '2026-12-10T00:00:00-03:00', to: '2026-12-11T00:00:00-03:00' });
  });
  it('o último dia fica incluído na virada de mês, de ano e em ano bissexto', () => {
    expect(periodRange('', '2026-12-31').to).toBe('2027-01-01T00:00:00-03:00');
    expect(periodRange('', '2026-11-30').to).toBe('2026-12-01T00:00:00-03:00');
    expect(periodRange('', '2028-02-28').to).toBe('2028-02-29T00:00:00-03:00');
    expect(periodRange('', '2028-02-29').to).toBe('2028-03-01T00:00:00-03:00');
  });
  it('só o início ou só o fim; data inexistente é ignorada', () => {
    expect(periodRange('2026-12-10', '')).toEqual({ from: '2026-12-10T00:00:00-03:00' });
    expect(periodRange('', '2026-12-10')).toEqual({ to: '2026-12-11T00:00:00-03:00' });
    expect(periodRange('2026-02-30', 'abc')).toEqual({});
  });
  it('o instante enviado cai no dia certo em Brasília', () => {
    const r = periodRange('2026-12-10', '2026-12-10');
    expect(new Date(r.from!).toISOString()).toBe('2026-12-10T03:00:00.000Z');
    expect(new Date(r.to!).toISOString()).toBe('2026-12-11T03:00:00.000Z');
  });
});

describe('problemas do período', () => {
  it('início depois do fim', () => expect(periodProblem('2026-12-11', '2026-12-10')).toBe('order'));
  it('366 dias (contando o último dia) passam; 367 não', () => {
    expect(periodProblem('2026-01-01', '2026-12-31')).toBeNull(); // 365 dias
    expect(periodProblem('2026-01-01', '2027-01-01')).toBeNull(); // 366 dias
    expect(periodProblem('2026-01-01', '2027-01-02')).toBe('tooLong'); // 367 dias
  });
  it('com um lado só não há problema', () => expect(periodProblem('2026-12-11', '')).toBeNull());
});

describe('filtros no endereço', () => {
  it('lê e escreve os quatro campos', () => {
    const id = '0190a000-0000-7000-8000-0000000000a4';
    const f = parseFilters({ action: 'link.change', actor: id, from: '2026-12-01', to: '2026-12-10' });
    expect(f).toEqual({ action: 'link.change', actor: id, from: '2026-12-01', to: '2026-12-10' });
    expect(filtersToSearch(f)).toBe(`?action=link.change&actor=${id}&from=2026-12-01&to=2026-12-10`);
    expect(parseFilters(new URLSearchParams(filtersToSearch(f)))).toEqual(f);
  });
  it('valor malformado vira filtro vazio e filtros vazios não deixam "?"', () => {
    const f = parseFilters({ action: 'hack', actor: 'x', from: '10/12/2026', to: ['2026-12-10', '2026-12-11'] });
    expect(f).toEqual({ action: '', actor: '', from: '', to: '2026-12-10' });
    expect(filtersToSearch({ action: '', actor: '', from: '', to: '' })).toBe('');
  });
});

it('a lista de ações com rótulo é a do contrato', () => {
  const spec = JSON.parse(readFileSync('contract/openapi.json', 'utf8')) as { components: { schemas: { AuditItem: { properties: { action: { enum: string[] } } } } } };
  expect([...AUDIT_ACTIONS].sort()).toEqual([...spec.components.schemas.AuditItem.properties.action.enum].sort());
});
