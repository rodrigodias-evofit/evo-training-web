import { useEffect, useState } from 'react';

export const SLOW_LOADING_MS = 10_000;

/** Devolve `true` depois de 10 segundos seguidos em `loading`. */
export function useSlowLoading(loading: boolean, ms: number = SLOW_LOADING_MS): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reinicia o aviso quando a carga termina
      setSlow(false);
      return;
    }
    const id = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(id);
  }, [loading, ms]);
  return loading && slow;
}
