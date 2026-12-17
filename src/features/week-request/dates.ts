/** AAAA-MM-DD para DD/MM/AAAA, sem passar por `Date` (que deslocaria o dia pelo fuso). */
export const formatDay = (iso: string): string => {
  const [y, mo, d] = iso.split('-');
  return y && mo && d ? `${d}/${mo}/${y}` : iso;
};
