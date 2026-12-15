import { useEffect, useRef } from 'react';

/** The explainer film. Plays silently while it is on screen; stays paused for anyone who asked for less motion. */
export default function Film() {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { const v = ref.current; if (!v || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.35 }); io.observe(v); return () => io.disconnect(); }, []);
  return <video ref={ref} src="/sealed.mp4" poster="/sealed-poster.jpg" width={1280} height={720} muted loop playsInline controls preload="metadata" aria-label="Animation: a sealed conversation is opened with a one-use link, messages pass through the server as ciphertext, both people sign the closing seal, the seals are written to Bitcoin, and the transcript is checked." />;
}
