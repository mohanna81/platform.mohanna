import React from 'react';

/** Renders free-text, newline-separated measure entries (mitigation/
 *  preventive/reactive measures are all stored as one big text field, one
 *  entry per line) as a clean bulleted list instead of one raw
 *  whitespace-pre-wrap blob -- several short lines back-to-back otherwise
 *  read as a disorganized wall of text. Falls back to a plain paragraph for
 *  a single-line value, where a lone bullet would look odd. */
export default function MeasureLines({ value, className = 'text-sm text-gray-700' }: { value?: string; className?: string }) {
  if (!value?.trim()) return <p className="text-sm text-gray-400 italic">—</p>;
  const lines = value.split('\n').map((line) => line.trim()).filter(Boolean);

  if (lines.length <= 1) {
    return <p className={`${className} leading-relaxed whitespace-pre-wrap break-words`}>{value.trim()}</p>;
  }

  return (
    <ul className={`${className} leading-relaxed space-y-1 list-disc pl-5`}>
      {lines.map((line, i) => (
        <li key={i} className="break-words">{line}</li>
      ))}
    </ul>
  );
}
