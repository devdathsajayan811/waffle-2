import { useSyncExternalStore } from 'react';

function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', changed);
      return () => m.removeEventListener('change', changed);
    },
    () => window.matchMedia(query).matches
  );
}

/** Matches Tailwind's `md` breakpoint: below it, panels become bottom sheets or full pages. */
export const useIsPhone = () => useMediaQuery('(max-width: 767px)');
