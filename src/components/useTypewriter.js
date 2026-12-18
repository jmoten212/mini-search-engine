import { useEffect, useState } from 'react';

const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// progress is derived from elapsed time so the speed stays steady regardless of frame rate
export function useTypewriter(text, charsPerSecond = 60) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setCount(text.length);
      return;
    }

    setCount(0);
    const startedAt = performance.now();
    let frame;

    function step(now) {
      const next = Math.min(text.length, Math.floor(((now - startedAt) / 1000) * charsPerSecond));
      setCount(next);
      if (next < text.length) frame = requestAnimationFrame(step);
    }

    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [text, charsPerSecond]);

  return { shown: text.slice(0, count), done: count >= text.length };
}
