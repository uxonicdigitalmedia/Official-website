import { useSearchParams } from 'react-router';

/** Filters live in the URL so lists are shareable and survive refresh/back. */
export function useUrlState<T extends Record<string, string | number | undefined>>(defaults: T) {
  const [params, setParams] = useSearchParams();
  const state = { ...defaults } as T;
  for (const k of Object.keys(defaults)) {
    const v = params.get(k);
    if (v !== null) (state as Record<string, unknown>)[k] = typeof defaults[k] === 'number' ? Number(v) || defaults[k] : v;
  }
  const set = (patch: Partial<T>, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries({ ...(resetPage && !('page' in patch) ? { page: undefined } : {}), ...patch })) {
      if (v === undefined || v === '' || v === defaults[k]) next.delete(k);
      else next.set(k, String(v));
    }
    setParams(next, { replace: true });
  };
  return [state, set] as const;
}
