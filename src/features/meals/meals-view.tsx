'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StateEmpty, StateError, StateForbidden, StateLoading, StateOffline } from '@/components/states';
import { useSlowLoading } from '@/components/states/use-slow-loading';
import { SessionRevoked } from '@/features/auth';
import { btnClass, fieldClass } from '@/features/shared';
import { formatTime } from '@/lib/format';
import { messages } from '@/lib/messages.pt-BR';
import { fetchMealDay, type Meal, type MealFailure, type MealSummary } from './api';
import { MealDaySummary, grams, kcalText } from './meal-day-summary';
import { MealPhoto, kindNames } from './meal-photo';

const m = messages.meals;
/** Fuso usado só até a primeira resposta trazer o fuso da equipe. */
const DEFAULT_TZ = 'America/Sao_Paulo';
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Dia de hoje (AAAA-MM-DD) num fuso. */
export function todayIn(tz: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return new Intl.DateTimeFormat('en-CA', { timeZone: DEFAULT_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  }
}
/** Soma dias a um dia do calendário, sem passar por fuso. */
export function shiftDay(day: string, delta: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}
const dayText = (day: string) => day.split('-').reverse().join('/');
/** Hora da refeição no fuso da equipe (o mesmo que decide o dia). */
function timeIn(iso: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  } catch {
    return formatTime(iso);
  }
}

type DayState = { s: 'loading' } | { s: 'ready'; data: MealSummary } | ({ s: 'failed' } & MealFailure);

/**
 * Carrega o dia pedido. Uma resposta antiga nunca troca a mais nova (troca rápida de dia). O estado guarda a chave do
 * dia: enquanto a resposta do dia atual não chega, a tela mostra "carregando". Guarda também o fuso da equipe.
 */
function useMealDay(athleteId: string, date: string) {
  const key = `${athleteId}|${date}`;
  const [got, setGot] = useState<{ key: string; v: DayState } | null>(null);
  const [tz, setTz] = useState(DEFAULT_TZ);
  const seq = useRef(0);
  const fetchDay = useCallback(async () => {
    const mine = ++seq.current;
    const r = await fetchMealDay(athleteId, date);
    if (mine !== seq.current) return;
    if (r.ok) setTz(r.data.timezone);
    setGot({ key, v: r.ok ? { s: 'ready', data: r.data } : { s: 'failed', ...r } });
  }, [athleteId, date, key]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- consulta a API e grava o resultado depois do await
  useEffect(() => { void fetchDay(); }, [fetchDay]);
  const reload = useCallback(async () => { setGot(null); await fetchDay(); }, [fetchDay]);
  useEffect(() => {
    const on = () => { void reload(); };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, [reload]);
  const state: DayState = got !== null && got.key === key ? got.v : { s: 'loading' };
  const slow = useSlowLoading(state.s === 'loading');
  return { state, slow, reload, tz };
}

const valuesOf = (meal: Meal) => {
  if (meal.kcal === null && meal.proteinG === null && meal.carbsG === null && meal.fatG === null) return m.noValue;
  const g = (n: number | null) => (n === null ? m.dash : grams(n));
  return m.values(meal.kcal === null ? m.dash : kcalText(meal.kcal), g(meal.proteinG), g(meal.carbsG), g(meal.fatG));
};

function MealItem({ meal, tz }: { meal: Meal; tz: string }) {
  const kind = m.kind[meal.kind] ?? m.kind.other!;
  const time = timeIn(meal.eatenAt, tz);
  const label = `${kind} ${m.at(time)}`;
  return (
    <li className="space-y-2 rounded border border-gray-500 p-3">
      <h3 className="font-semibold">{kind} <span className="font-normal">{m.at(time)}</span></h3>
      <p className="whitespace-pre-wrap break-words">{meal.description}</p>
      <p className="text-sm break-words">{valuesOf(meal)}</p>
      {!meal.confirmed && <p className="text-sm font-medium">{m.notConfirmed}</p>}
      {meal.source === 'ai' && <p className="text-sm">{m.fromEstimate}</p>}
      {meal.photoId && <MealPhoto key={meal.photoId} photoId={meal.photoId} mealLabel={label} />}
    </li>
  );
}

function ConsentMissing({ kinds, athleteId }: { kinds: string[]; athleteId: string }) {
  return (
    <div role="alert" className="mx-auto max-w-md space-y-2 p-6 text-center">
      <h2 className="text-lg font-semibold">{m.consentTitle(kindNames(kinds))}</h2>
      <p className="text-sm">{m.consentHelp}</p>
      <p><Link href={`/athletes/${athleteId}`} className="inline-flex min-h-11 items-center underline focus-visible:outline-2 focus-visible:outline-offset-2">{m.consentLink}</Link></p>
    </div>
  );
}

function DayNav({ date, today, onChange }: { date: string; today: string; onChange: (d: string) => void }) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <button type="button" className={btnClass} onClick={() => onChange(shiftDay(date, -1))}>{m.prevDay}</button>
      <div className="min-w-0">
        <label htmlFor="meal-day" className="block text-sm font-medium">{m.day}</label>
        <input id="meal-day" type="date" className={fieldClass} value={date} max={today}
          onChange={(e) => { if (ISO_DAY.test(e.target.value)) onChange(e.target.value); }} />
      </div>
      <button type="button" className={btnClass} disabled={date >= today} onClick={() => onChange(shiftDay(date, 1))}>{m.nextDay}</button>
      {date !== today && <button type="button" className={btnClass} onClick={() => onChange(today)}>{m.today}</button>}
    </div>
  );
}

/**
 * Refeições do aluno vistas pelo treinador: escolha do dia, resumo e lista. Só leitura.
 * Estados: carregando, vazio, erro, sem internet, sem permissão e autorização do aluno que falta.
 */
export function MealsView({ athleteId }: { athleteId: string }) {
  const [date, setDate] = useState(() => todayIn(DEFAULT_TZ));
  const { state, slow, reload, tz } = useMealDay(athleteId, date);
  const today = todayIn(tz);
  const retry = () => { void reload(); };

  if (state.s === 'failed') {
    if (state.status === 401) return <SessionRevoked />;
    if (state.status === 403 && state.code === 'CONSENT_REQUIRED') return <ConsentMissing kinds={state.kinds.length ? state.kinds : ['health', 'health_diary']} athleteId={athleteId} />;
    if (state.status === 403) return <StateForbidden />;
    if (state.status === 404) return <StateEmpty title={m.notFound} />;
  }
  return (
    <div className="space-y-4">
      <p className="text-sm">{m.intro}</p>
      <DayNav date={date} today={today} onChange={setDate} />
      <h2 className="text-xl font-semibold">{m.dayHeading(dayText(date))}</h2>
      {state.s === 'loading' && <StateLoading slow={slow} onRetry={retry} />}
      {state.s === 'failed' && (state.offline ? <StateOffline /> : <StateError onRetry={retry} />)}
      {state.s === 'ready' && (
        <>
          <MealDaySummary summary={state.data} />
          {state.data.items.length === 0 ? <StateEmpty title={m.empty} /> : (
            <ul aria-label={m.list} className="space-y-3">
              {state.data.items.map((meal) => <MealItem key={meal.id} meal={meal} tz={state.data.timezone} />)}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
