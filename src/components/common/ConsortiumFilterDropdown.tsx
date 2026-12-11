'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useConsortium } from '@/lib/context/ConsortiumContext';
import { getConsortiumLifecycle } from '@/lib/utils/consortiumLifecycle';

/**
 * Global header control -- lets the user narrow every page's lists and
 * counts down to a subset of the consortia their role can see. Closed
 * consortia stay selectable (with a status badge) rather than being hidden,
 * so the user can deliberately include a closed consortium's data.
 */
export default function ConsortiumFilterDropdown() {
  const { allConsortia, selectedConsortiumIds, setSelectedConsortiumIds, isFilterActive } = useConsortium();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (allConsortia.length === 0) return null;

  const toggleConsortium = (id: string) => {
    if (selectedConsortiumIds.includes(id)) {
      setSelectedConsortiumIds(selectedConsortiumIds.filter((existing) => existing !== id));
    } else {
      setSelectedConsortiumIds([...selectedConsortiumIds, id]);
    }
  };

  const selectedCount = selectedConsortiumIds.length;
  const singleSelected = selectedCount === 1
    ? allConsortia.find((c) => c._id === selectedConsortiumIds[0])
    : undefined;

  let label = 'All consortia';
  if (singleSelected) {
    label = singleSelected.name;
  } else if (selectedCount > 1) {
    label = `${selectedCount} consortia`;
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full border text-xs sm:text-sm font-semibold transition cursor-pointer max-w-[260px] ${
          isFilterActive
            ? 'bg-[#2a9d8f]/10 text-[#2a9d8f] border-[#2a9d8f]/30 hover:bg-[#2a9d8f]/20'
            : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
        }`}
        title={singleSelected ? singleSelected.name : 'Filter the whole app down to selected consortia'}
      >
        <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4h18M6 8h12M10 12h4" />
        </svg>
        <span className="truncate">{label}</span>
        <svg className={`w-3.5 h-3.5 flex-shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-[22rem] max-w-[90vw] bg-white border border-gray-200 rounded-xl shadow-lg z-50 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-gray-100">
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Filter by consortium</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedConsortiumIds(allConsortia.map((c) => c._id))}
                className="text-xs text-[#2a9d8f] hover:underline cursor-pointer"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={() => setSelectedConsortiumIds([])}
                className="text-xs text-gray-500 hover:underline cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="max-h-72 overflow-y-auto">
            {allConsortia.map((c) => {
              const checked = selectedConsortiumIds.includes(c._id);
              const lifecycle = getConsortiumLifecycle(c);
              return (
                <label
                  key={c._id}
                  title={c.name}
                  className="flex items-start gap-2.5 px-3 py-2.5 text-sm hover:bg-gray-50 cursor-pointer border-b border-gray-50 last:border-b-0"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleConsortium(c._id)}
                    className="w-4 h-4 mt-0.5 rounded border-gray-300 text-[#2a9d8f] focus:ring-[#2a9d8f] cursor-pointer flex-shrink-0"
                  />
                  <span className="flex-1 min-w-0 whitespace-normal break-words text-gray-800">{c.name}</span>
                  {lifecycle.isClosed && (
                    <span
                      className={`text-[10px] font-medium px-2 py-0.5 rounded-full flex-shrink-0 whitespace-nowrap ${
                        lifecycle.isExpired
                          ? 'bg-gray-100 text-gray-500'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {lifecycle.isExpired ? 'Closed' : `Closes in ${lifecycle.daysRemaining}d`}
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
