const TZ = 'America/Sao_Paulo'; // fuso da equipe; a API decide se a data é futura
/** Dia de hoje no fuso da equipe, no formato AAAA-MM-DD. */
export const todayIso = (now: Date = new Date()): string => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
/** AAAA-MM-DD para DD/MM/AAAA, sem passar por `Date` (que deslocaria o dia pelo fuso). */
export const formatDay = (iso: string): string => {
  const [y, mo, d] = iso.split('-');
  return y && mo && d ? `${d}/${mo}/${y}` : iso;
};
