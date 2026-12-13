import React from 'react';

const BULLET_RE = /^[-•]\s+(.*)$/;
const NUMBERED_RE = /^\d+[.)]\s+(.*)$/;

/** Splits a single line on **bold** markers into text/<strong> nodes.
 *  Only ever emits the original text content wrapped in elements — never
 *  HTML — so it can't inject markup even if the source text contains
 *  literal angle brackets or other HTML-looking characters. */
function renderInlineBold(text: string, keyPrefix: string): React.ReactNode[] {
  const parts = text.split(/(\*\*.+?\*\*)/g).filter(Boolean);
  return parts.map((part, i) => {
    const match = part.match(/^\*\*(.+)\*\*$/);
    return match
      ? <strong key={`${keyPrefix}-b${i}`}>{match[1]}</strong>
      : <React.Fragment key={`${keyPrefix}-t${i}`}>{part}</React.Fragment>;
  });
}

/** Renders a small, safe-by-construction "mini markdown" subset: **bold**,
 *  "- "/"• " bullet lines, "1. " numbered lines, and plain lines.
 *  Deliberately not a full markdown parser and never uses
 *  dangerouslySetInnerHTML — keep it that way; anything richer needs a real
 *  sanitizer on both write and read paths.
 *
 *  `autoBulletPlainLines` (default true) controls what an unprefixed,
 *  non-empty line becomes: meeting minutes are typically jotted one short
 *  thought per line, inconsistently prefixed, and rendering the unprefixed
 *  ones as flush, unmarked paragraphs made several in a row read as one
 *  dense, hard-to-scan block -- so by default every run of them is grouped
 *  into a single bulleted list regardless of whether "- "/"• " was typed.
 *  Risk mitigation/preventive/reactive measures use the opposite: typing a
 *  plain line and never touching the toolbar's bullet button should not
 *  silently turn it into a bulleted list in the preview -- pass `false`
 *  there so only explicitly "- "/"• "-prefixed lines become list items and
 *  everything else stays its own plain paragraph. */
export function renderMiniMarkdown(
  text: string | undefined | null,
  options?: { autoBulletPlainLines?: boolean }
): React.ReactNode {
  const autoBulletPlainLines = options?.autoBulletPlainLines ?? true;
  if (!text) return null;
  const lines = text.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const numberedMatch = lines[i].match(NUMBERED_RE);

    if (numberedMatch) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(NUMBERED_RE);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      const groupKey = key++;
      blocks.push(
        <ol key={`ol-${groupKey}`} className="list-decimal pl-5 space-y-1">
          {items.map((item, idx) => <li key={idx}>{renderInlineBold(item, `ol-${groupKey}-${idx}`)}</li>)}
        </ol>
      );
      continue;
    }

    if (lines[i].trim() === '') {
      blocks.push(<div key={`sp-${key++}`} className="h-2" />);
      i++;
      continue;
    }

    if (autoBulletPlainLines) {
      const items: string[] = [];
      while (i < lines.length && lines[i].trim() !== '' && !lines[i].match(NUMBERED_RE)) {
        const m = lines[i].match(BULLET_RE);
        items.push(m ? m[1] : lines[i]);
        i++;
      }
      const groupKey = key++;
      blocks.push(
        <ul key={`ul-${groupKey}`} className="list-disc pl-5 space-y-1">
          {items.map((item, idx) => <li key={idx}>{renderInlineBold(item, `ul-${groupKey}-${idx}`)}</li>)}
        </ul>
      );
      continue;
    }

    // Only an explicit "- "/"• " prefix becomes a bulleted list -- group
    // consecutive explicitly-prefixed lines together, stopping the group at
    // the first unprefixed line.
    if (lines[i].match(BULLET_RE)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(BULLET_RE);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      const groupKey = key++;
      blocks.push(
        <ul key={`ul-${groupKey}`} className="list-disc pl-5 space-y-1">
          {items.map((item, idx) => <li key={idx}>{renderInlineBold(item, `ul-${groupKey}-${idx}`)}</li>)}
        </ul>
      );
      continue;
    }

    // Plain, unprefixed line -- its own paragraph, exactly as typed.
    const lineKey = key++;
    blocks.push(<p key={`p-${lineKey}`}>{renderInlineBold(lines[i], `p-${lineKey}`)}</p>);
    i++;
  }

  return <div className="space-y-2">{blocks}</div>;
}
