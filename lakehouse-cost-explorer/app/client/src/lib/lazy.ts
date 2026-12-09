import { useEffect, useRef, useState } from 'react';

const canObserve = typeof IntersectionObserver !== 'undefined';

/** True once the element has come within `margin` of the viewport (stays true), so off-screen work can wait. */
export function useInView<T extends Element>(margin = '200px'): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(!canObserve);
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return undefined;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) setSeen(true); }, { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [seen, margin]);
  return [ref, seen];
}

/** Renders a long list in batches: the first `step` rows, then `step` more each time the sentinel nears the viewport. */
export function useProgressive<T>(rows: T[], step = 50) {
  const [count, setCount] = useState(step);
  const [seenRows, setSeenRows] = useState(rows);
  if (rows !== seenRows) { setSeenRows(rows); setCount(step); }   // a new list (filter, sort) starts from the first batch again
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || count >= rows.length || !canObserve) return undefined;
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) setCount((c) => c + step); }, { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [count, rows.length, step]);
  return { visible: canObserve ? rows.slice(0, count) : rows, sentinel, hasMore: canObserve && count < rows.length };
}
