'use client';

import { useEffect, useRef } from 'react';

/**
 * A background clip for the landing page: muted, looping, inline, with a poster.
 *
 * - `eager` (the hero): the file is requested straight away.
 * - otherwise the file is only requested once the slot scrolls near the screen (preload="none" + IntersectionObserver),
 *   and it plays only while on screen, so a phone has one clip running at a time.
 * - When the clip is not there yet (`src` null) the poster still stands in, so the page works before Derrick drops the file.
 * - Reduced-motion users get the poster only (the video is hidden by CSS and never asked to play).
 */
export default function LazyVideo({ src, poster, className, eager = false, alt = '' }: {
  src: string | null;
  poster: string | null;
  className?: string;
  eager?: boolean;
  alt?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !src) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.muted = true; // React does not always write the attribute; the property is what autoplay policies check.
    let loaded = eager;
    if (eager) el.src = src;
    const tryPlay = () => { el.play().catch(() => { /* autoplay refused: the poster stays */ }); };
    const io = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (e.isIntersecting) {
          if (!loaded) { el.src = src; el.load(); loaded = true; }
          tryPlay();
        } else if (loaded) {
          el.pause();
        }
      }
    }, { rootMargin: '200px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [src, eager]);

  if (!src) {
    if (!poster) return <div className={className} aria-hidden="true" />;
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={poster} alt={alt} className={className} loading={eager ? 'eager' : 'lazy'} aria-hidden={alt ? undefined : 'true'} />;
  }
  return (
    <video
      ref={ref}
      className={className}
      poster={poster ?? undefined}
      autoPlay={eager}
      muted
      loop
      playsInline
      preload={eager ? 'auto' : 'none'}
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}
