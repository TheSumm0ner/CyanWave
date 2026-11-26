import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface MarqueeTextProps {
  text: string;
  as?: 'span' | 'p' | 'h1' | 'h2' | 'dd' | 'div';
  className?: string;
  style?: React.CSSProperties;
  gapPx?: number;
  pauseMs?: number;
  speedPxPerSec?: number;
}

export const MarqueeText: React.FC<MarqueeTextProps> = ({
  text,
  as: Tag = 'span',
  className = '',
  style,
  gapPx = 44,
  pauseMs = 3000,
  speedPxPerSec = 38,
}) => {
  const containerRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLSpanElement | null>(null);
  const primaryRef = useRef<HTMLSpanElement | null>(null);
  const cloneRef = useRef<HTMLSpanElement | null>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => {
      setPrefersReducedMotion(e.matches);
    };
    mq.addEventListener?.('change', onChange);
    return () => {
      mq.removeEventListener?.('change', onChange);
    };
  }, []);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const primary = primaryRef.current;
    if (!container || !primary) return;

    const measure = () => {
      const containerWidth = container.clientWidth;
      const textWidth = primary.getBoundingClientRect().width;
      const overflows = containerWidth > 0 && textWidth > containerWidth + 1.5;
      setIsOverflowing((prev) => (prev === overflows ? prev : overflows));
    };

    measure();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(container);
    }

    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) measure();
      });
    }

    return () => {
      cancelled = true;
      ro?.disconnect();
    };
  }, [text]);

  useEffect(() => {
    const track = trackRef.current;
    const primary = primaryRef.current;
    const clone = cloneRef.current;

    if (!isOverflowing || prefersReducedMotion || !track || !primary || !clone) {
      if (track) {
        track.style.transform = 'translate3d(0, 0, 0)';
      }
      return;
    }

    const primaryRect = primary.getBoundingClientRect();
    const cloneRect = clone.getBoundingClientRect();
    const distance = cloneRect.left - primaryRect.left;

    if (!Number.isFinite(distance) || distance <= 0) return;

    const scrollMs = Math.max(2500, Math.round((distance / speedPxPerSec) * 1000));
    const totalMs = pauseMs + scrollMs;
    const pauseOffset = Math.min(0.88, pauseMs / totalMs);

    const anim = track.animate(
      [
        { transform: 'translate3d(0, 0, 0)', offset: 0 },
        { transform: 'translate3d(0, 0, 0)', offset: pauseOffset },
        { transform: `translate3d(-${distance}px, 0, 0)`, offset: 1 },
      ],
      {
        duration: totalMs,
        iterations: Infinity,
        easing: 'linear',
      }
    );

    return () => {
      anim.cancel();
    };
  }, [isOverflowing, prefersReducedMotion, text, gapPx, pauseMs, speedPxPerSec]);

  const shouldAnimate = isOverflowing && !prefersReducedMotion;

  return (
    <Tag
      ref={containerRef as React.RefObject<never>}
      className={`block min-w-0 max-w-full whitespace-nowrap ${
        prefersReducedMotion && isOverflowing
          ? 'overflow-hidden text-ellipsis'
          : 'overflow-x-clip'
      } ${shouldAnimate ? 'w-full' : 'w-fit'} ${className}`}
      style={{
        ...style,
        ...(shouldAnimate
          ? {
              maskImage:
                'linear-gradient(to right, black 0%, black calc(100% - 14px), transparent 100%)',
              WebkitMaskImage:
                'linear-gradient(to right, black 0%, black calc(100% - 14px), transparent 100%)',
            }
          : {}),
      }}
    >
      <span
        ref={trackRef}
        className="inline-flex items-baseline whitespace-nowrap will-change-transform"
      >
        <span ref={primaryRef} className="inline-block whitespace-nowrap">
          {text}
        </span>
        {shouldAnimate && (
          <span
            ref={cloneRef}
            aria-hidden="true"
            className="inline-block whitespace-nowrap"
            style={{ paddingLeft: `${gapPx}px` }}
          >
            {text}
          </span>
        )}
      </span>
    </Tag>
  );
};
