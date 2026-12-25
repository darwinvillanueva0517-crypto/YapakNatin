import { useEffect, useState } from 'react';

/**
 * Returns true when the app is either rendered inside the desktop Mobile Preview
 * bezel (`forceMobile`) or on a mobile-width viewport (`< breakpoint`).
 */
export function useIsMobile(forceMobile = false, breakpoint = 768): boolean {
  const [viewportMobile, setViewportMobile] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia(`(max-width: ${breakpoint - 1}px)`).matches;
    }
    return window.innerWidth < breakpoint;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (typeof window.matchMedia !== 'function') {
      const updateFromWidth = () => setViewportMobile(window.innerWidth < breakpoint);
      updateFromWidth();
      window.addEventListener('resize', updateFromWidth);
      return () => window.removeEventListener('resize', updateFromWidth);
    }

    const mq = window.matchMedia(`(max-width: ${breakpoint - 1}px)`);
    const update = () => setViewportMobile(mq.matches);
    update();

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }

    if (typeof mq.addListener === 'function') {
      mq.addListener(update);
      return () => mq.removeListener(update);
    }

    return undefined;
  }, [breakpoint]);

  return forceMobile || viewportMobile;
}
