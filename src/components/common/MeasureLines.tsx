import React from 'react';
import ExpandableBlock from './ExpandableBlock';

interface MeasureLinesProps {
  value?: string;
  className?: string;
  /** Tailwind "from-*" token matching whatever this sits on top of, so the
   *  "Show more" fade-out blends in instead of showing a visible seam. */
  fadeFrom?: string;
}

/** Renders free-text, newline-separated measure entries (mitigation/
 *  preventive/reactive measures are all stored as one big text field, one
 *  entry per line) as a clean bulleted list instead of one raw
 *  whitespace-pre-wrap blob -- several short lines back-to-back otherwise
 *  read as a disorganized wall of text. Falls back to a plain paragraph for
 *  a single-line value, where a lone bullet would look odd. Long lists are
 *  capped with a "Show more" toggle instead of running on indefinitely. */
export default function MeasureLines({ value, className = 'text-sm text-gray-700', fadeFrom = 'from-white' }: MeasureLinesProps) {
  if (!value?.trim()) return <p className="text-sm text-gray-400 italic">—</p>;
  const lines = value.split('\n').map((line) => line.trim()).filter(Boolean);

  if (lines.length <= 1) {
    return <p className={`${className} leading-relaxed whitespace-pre-wrap break-words`}>{value.trim()}</p>;
  }

  return (
    <ExpandableBlock collapsedHeight={176} fadeFrom={fadeFrom}>
      <ul className={`${className} leading-relaxed space-y-2`}>
        {lines.map((line, i) => (
          <li key={i} className="flex items-start gap-2.5 break-words">
            <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-current opacity-50 flex-shrink-0" />
            <span>{line}</span>
          </li>
        ))}
      </ul>
    </ExpandableBlock>
  );
}
