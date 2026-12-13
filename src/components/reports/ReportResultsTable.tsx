import React from 'react';
import { ReportColumn } from '@/lib/reports/types';

interface ReportResultsTableProps<T> {
  items: T[];
  columns: ReportColumn<T>[];
  getId: (item: T) => string;
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  // Keeps the table from becoming unreadably wide -- the remaining columns
  // are still exported to PDF/Excel/CSV, just not shown in this preview grid.
  maxVisibleColumns?: number;
}

export default function ReportResultsTable<T>({
  items,
  columns,
  getId,
  selectedIds,
  onToggle,
  onSelectAll,
  onClearSelection,
  maxVisibleColumns = 5,
}: ReportResultsTableProps<T>) {
  const visibleColumns = columns.slice(0, maxVisibleColumns);
  const allSelected = items.length > 0 && items.every((item) => selectedIds.has(getId(item)));

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-gray-200 bg-gray-50">
        <span className="text-sm text-gray-600">
          {items.length} result{items.length === 1 ? '' : 's'} · {selectedIds.size} selected
        </span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onSelectAll}
            className="text-sm font-medium text-[#2a9d8f] hover:underline"
            disabled={items.length === 0}
          >
            Select all matching
          </button>
          <button
            type="button"
            onClick={onClearSelection}
            className="text-sm font-medium text-gray-500 hover:underline"
            disabled={selectedIds.size === 0}
          >
            Clear
          </button>
        </div>
      </div>
      <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 sticky top-0">
            <tr>
              <th className="px-4 py-2 text-left w-10">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={() => (allSelected ? onClearSelection() : onSelectAll())}
                  aria-label="Select all"
                />
              </th>
              {visibleColumns.map((column) => (
                <th key={column.key} className="px-4 py-2 text-left font-semibold text-gray-700 whitespace-nowrap">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={visibleColumns.length + 1} className="px-4 py-8 text-center text-gray-400">
                  No records match the current filters.
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const id = getId(item);
                const checked = selectedIds.has(id);
                return (
                  <tr
                    key={id}
                    className={`border-t border-gray-100 cursor-pointer ${checked ? 'bg-[#2a9d8f]/5' : 'hover:bg-gray-50'}`}
                    onClick={() => onToggle(id)}
                  >
                    <td className="px-4 py-2" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={checked} onChange={() => onToggle(id)} aria-label="Select row" />
                    </td>
                    {visibleColumns.map((column) => (
                      <td key={column.key} className="px-4 py-2 text-gray-700 max-w-[260px] truncate" title={column.value(item)}>
                        {column.value(item) || '—'}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
