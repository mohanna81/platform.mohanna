'use client';
import React, { useRef } from 'react';
import { renderMiniMarkdown } from '@/lib/utils/miniMarkdown';

interface FormattedTextAreaProps {
  id?: string;
  name?: string;
  label?: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  helperText?: string;
  rows?: number;
  minHeight?: string;
  className?: string;
  showPreview?: boolean;
  /** Passed through to renderMiniMarkdown -- see its doc comment. Defaults
   *  to true (meeting-minutes behavior); mitigation/preventive/reactive
   *  measure fields pass false so an unprefixed line isn't silently
   *  rendered as a bullet just because the toolbar's list button wasn't
   *  clicked. */
  autoBulletPlainLines?: boolean;
}

const BULLET_LINE_RE = /^(\s*)([-•])\s+/;
const NUMBERED_LINE_RE = /^(\s*)(\d+)[.)]\s+/;
const LINE_PREFIX_RE = /^([-•]\s+|\d+[.)]\s+)/;

function getLineBounds(value: string, start: number, end: number) {
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  let lineEnd = value.indexOf('\n', end);
  if (lineEnd === -1) lineEnd = value.length;
  return { lineStart, lineEnd };
}

/** A textarea with a small toolbar that inserts a lightweight,
 *  safe-by-construction markdown-like syntax (**bold**, "- " bullets,
 *  "1. " numbers) — rendered via renderMiniMarkdown wherever minutes/
 *  measures are displayed. No raw HTML is ever produced, so nothing
 *  here needs sanitizing on write or on read. Pressing Enter inside a
 *  bullet/numbered line continues the list; pressing it on an empty
 *  list line exits the list, like a modern note-taking editor. */
const FormattedTextArea: React.FC<FormattedTextAreaProps> = ({
  id, name, label, value, onChange, placeholder, required, disabled, error, helperText,
  rows = 4, minHeight, className = '', showPreview = true, autoBulletPlainLines = true,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const applyChange = (newValue: string, selStart: number, selEnd: number) => {
    onChange(newValue);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(selStart, selEnd);
      }
    });
  };

  const handleBold = () => {
    const el = textareaRef.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    const selected = value.slice(start, end);
    if (selected) {
      const newValue = value.slice(0, start) + `**${selected}**` + value.slice(end);
      applyChange(newValue, start + 2, end + 2);
    } else {
      const newValue = value.slice(0, start) + '****' + value.slice(end);
      applyChange(newValue, start + 2, start + 2);
    }
  };

  const applyLinePrefixes = (getPrefix: (lineIndex: number) => string) => {
    const el = textareaRef.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    const { lineStart, lineEnd } = getLineBounds(value, start, end);
    const block = value.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    const newBlock = lines.map((line, i) => `${getPrefix(i)}${line.replace(LINE_PREFIX_RE, '')}`).join('\n');
    const newValue = value.slice(0, lineStart) + newBlock + value.slice(lineEnd);
    applyChange(newValue, lineStart + newBlock.length, lineStart + newBlock.length);
  };

  const handleBulletList = () => applyLinePrefixes(() => '- ');
  const handleNumberedList = () => applyLinePrefixes((i) => `${i + 1}. `);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    const el = textareaRef.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    if (start !== end) return;

    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const currentLine = value.slice(lineStart, start);

    const bulletMatch = currentLine.match(BULLET_LINE_RE);
    const numberedMatch = currentLine.match(NUMBERED_LINE_RE);
    const match = bulletMatch || numberedMatch;
    if (!match) return;

    e.preventDefault();
    const content = currentLine.slice(match[0].length);
    if (!content.trim()) {
      const newValue = value.slice(0, lineStart) + value.slice(start);
      applyChange(newValue, lineStart, lineStart);
      return;
    }

    const prefix = bulletMatch
      ? `${bulletMatch[1]}${bulletMatch[2]} `
      : `${numberedMatch![1]}${parseInt(numberedMatch![2], 10) + 1}. `;
    const newValue = value.slice(0, start) + '\n' + prefix + value.slice(end);
    const caret = start + 1 + prefix.length;
    applyChange(newValue, caret, caret);
  };

  const toolbarBtn = 'inline-flex items-center justify-center w-8 h-8 rounded-md text-gray-500 hover:bg-white hover:text-[#2a9d8f] hover:shadow-sm transition disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="w-full">
      {label && (
        <label htmlFor={id || name} className="block text-sm font-medium text-gray-700 mb-1">
          {label}
          {required && <span className="text-red-500 ml-1">*</span>}
        </label>
      )}

      <div className={`border rounded-lg overflow-hidden ${error ? 'border-red-300' : 'border-gray-200'} focus-within:ring-2 focus-within:ring-[#2a9d8f]/20 focus-within:border-[#2a9d8f]`}>
        <div className="flex items-center gap-0.5 p-1.5 bg-gray-50 border-b border-gray-200">
          <button type="button" className={toolbarBtn} onMouseDown={e => e.preventDefault()} onClick={handleBold} disabled={disabled} title="Bold selected text">
            <span className="text-sm font-bold">B</span>
          </button>
          <span className="w-px h-5 bg-gray-200 mx-1" />
          <button type="button" className={toolbarBtn} onMouseDown={e => e.preventDefault()} onClick={handleBulletList} disabled={disabled} title="Bullet list">
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path fillRule="evenodd" d="M2 4.75A.75.75 0 012.75 4h.5a.75.75 0 010 1.5h-.5A.75.75 0 012 4.75zM6 4.75A.75.75 0 016.75 4h10.5a.75.75 0 010 1.5H6.75A.75.75 0 016 4.75zM2 9.75A.75.75 0 012.75 9h.5a.75.75 0 010 1.5h-.5A.75.75 0 012 9.75zM6 9.75A.75.75 0 016.75 9h10.5a.75.75 0 010 1.5H6.75A.75.75 0 016 9.75zM2 14.75a.75.75 0 01.75-.75h.5a.75.75 0 010 1.5h-.5a.75.75 0 01-.75-.75zM6 14.75a.75.75 0 01.75-.75h10.5a.75.75 0 010 1.5H6.75a.75.75 0 01-.75-.75z" clipRule="evenodd" />
            </svg>
          </button>
          <button type="button" className={toolbarBtn} onMouseDown={e => e.preventDefault()} onClick={handleNumberedList} disabled={disabled} title="Numbered list">
            <span className="text-[13px] font-bold tracking-tight">1.</span>
          </button>
          <span className="ml-auto mr-1 text-[11px] text-gray-400 select-none hidden sm:inline">Enter continues a list</span>
        </div>
        <textarea
          ref={textareaRef}
          id={id || name}
          name={name}
          rows={rows}
          className={`w-full border-0 px-3 py-2.5 text-base focus:outline-none focus:ring-0 resize-vertical bg-white ${minHeight || ''} ${className}`}
          value={value}
          onChange={e => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
        />
      </div>

      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
      {helperText && !error && <p className="mt-1 text-sm text-gray-500">{helperText}</p>}

      {showPreview && !!value?.trim() && (
        <div className="mt-2 border border-gray-100 bg-gray-50 rounded-lg p-3 text-sm text-gray-700">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-1.5">Preview</p>
          {renderMiniMarkdown(value, { autoBulletPlainLines })}
        </div>
      )}
    </div>
  );
};

export default FormattedTextArea;
