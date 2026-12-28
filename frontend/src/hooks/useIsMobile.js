import { useState, useEffect } from 'react';

/**
 * True when the viewport is at or below `breakpoint` px.
 * Use for JS-level decisions (e.g. drawer vs static sidebar) that CSS
 * media queries can't express. For pure styling, prefer the .rp-* classes
 * in src/styles/responsive.css instead.
 */
const useIsMobile = (breakpoint = 768) => {
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= breakpoint
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= breakpoint);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [breakpoint]);

  return isMobile;
};

export default useIsMobile;
