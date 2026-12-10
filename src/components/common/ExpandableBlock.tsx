'use client';
import React, { useState, useRef, useLayoutEffect } from 'react';

interface ExpandableBlockProps {
  children: React.ReactNode;
  /** Collapsed height in px before a "Show more" toggle appears. */
  collapsedHeight?: number;
  /** Tailwind "from-*" color token for the fade-out overlay — must match
   *  whatever background this sits on, or the fade reads as a visible seam
   *  instead of a smooth cutoff. */
  fadeFrom?: string;
  className?: string;
}

/** Caps a long block of content (a long list of measures, meeting minutes,
 *  etc.) to a fixed height with a fade-out and a "Show more" toggle, instead
 *  of letting it run on indefinitely and dominate the page. Only engages
 *  when the content actually overflows the collapsed height. */
export default function ExpandableBlock({ children, collapsedHeight = 180, fadeFrom = 'from-white', className = '' }: ExpandableBlockProps) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    setOverflows(el.scrollHeight > collapsedHeight + 8);
    // Re-measure whenever the rendered content changes shape/size.
  }, [children, collapsedHeight]);

  return (
    <div className={className}>
      <div
        ref={contentRef}
        className="relative overflow-hidden transition-[max-height] duration-300 ease-in-out"
        style={{ maxHeight: expanded || !overflows ? undefined : collapsedHeight }}
      >
        {children}
        {!expanded && overflows && (
          <div className={`pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t ${fadeFrom} to-transparent`} />
        )}
      </div>
      {overflows && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-2 text-xs font-semibold text-[#2a9d8f] hover:text-[#21867a] inline-flex items-center gap-1 cursor-pointer"
        >
          {expanded ? 'Show less' : 'Show more'}
          <svg className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      )}
    </div>
  );
}
