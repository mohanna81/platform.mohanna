import React, { useState } from 'react';
import Modal from '@/components/common/Modal';
import Button from '@/components/common/Button';
import { ConsortiumReportModel } from '@/lib/reports/consortiumReport';
import { RISK_COLUMNS, ACTION_ITEM_COLUMNS, MEETING_COLUMNS } from '@/lib/reports/columns';
import { ReportColumn } from '@/lib/reports/types';
import { exportConsortiumReportToExcel, exportConsortiumReportToCsv } from '@/lib/reports/consortiumExporters';
import { exportConsortiumReportToPdf } from '@/lib/reports/exportConsortiumToPdf';
import { showToast } from '@/lib/utils/toast';

interface ConsortiumReportPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  model: ConsortiumReportModel | null;
}

function MiniSection<T>({ title, items, columns }: { title: string; items: T[]; columns: ReportColumn<T>[] }) {
  const visibleColumns = columns.slice(0, 4);
  return (
    <div>
      <h4 className="text-sm font-semibold text-[#0b1320] mb-2">{title} ({items.length})</h4>
      {items.length === 0 ? (
        <p className="text-xs text-gray-400 mb-3">None for this consortium.</p>
      ) : (
        <div className="border border-gray-200 rounded-lg overflow-hidden mb-3">
          <div className="max-h-[180px] overflow-auto">
            <table className="min-w-full text-xs">
              <thead className="bg-gray-50 sticky top-0 z-10">
                <tr>
                  {visibleColumns.map((column) => (
                    <th key={column.key} className="px-2.5 py-1.5 text-left font-semibold text-gray-700 whitespace-nowrap">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={index} className="border-t border-gray-100">
                    {visibleColumns.map((column) => (
                      <td key={column.key} className="px-2.5 py-1.5 text-gray-700 max-w-[180px] truncate" title={column.value(item)}>
                        {column.value(item) || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ConsortiumReportPreviewModal({ isOpen, onClose, model }: ConsortiumReportPreviewModalProps) {
  const [downloading, setDownloading] = useState<'pdf' | 'excel' | 'csv' | null>(null);

  if (!model) return null;

  const handleDownload = async (format: 'pdf' | 'excel' | 'csv') => {
    setDownloading(format);
    try {
      if (format === 'pdf') await exportConsortiumReportToPdf(model);
      else if (format === 'excel') exportConsortiumReportToExcel(model);
      else exportConsortiumReportToCsv(model);
    } catch (error) {
      console.error(`Error exporting ${format} consortium report:`, error);
      showToast.error(`Failed to generate the ${format.toUpperCase()} file`);
    } finally {
      setDownloading(null);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`${model.consortiumName} -- Consortium Report`} size="2xl">
      <div className="space-y-4">
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <h4 className="text-sm font-semibold text-[#0b1320] mb-3">Executive Summary</h4>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
            {model.statTiles.map((tile) => (
              <div key={tile.label} className="rounded-lg bg-[#F5FAF9] border border-[#2a9d8f]/20 px-3 py-2.5 text-center">
                <p className="text-xl font-bold text-[#2a9d8f]">{tile.value}</p>
                <p className="text-[11px] text-gray-500 mt-0.5 leading-tight">{tile.label}</p>
              </div>
            ))}
          </div>
          <p className="text-sm text-gray-700 leading-relaxed">{model.briefing}</p>
        </div>

        <div className="rounded-xl border border-[#2a9d8f]/30 bg-[#F5FAF9] p-4">
          <p className="text-base font-semibold text-[#0b1320]">
            {model.risks.length} Risks · {model.actionItems.length} Action Items · {model.meetings.length} Meetings
          </p>
          <p className="text-xs text-gray-500 mt-0.5">
            Generated {model.generatedAt.toLocaleString()} by {model.generatedBy}
          </p>
          {model.filtersSummary.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {model.filtersSummary.map((filter) => (
                <span key={filter} className="text-xs bg-white border border-gray-200 rounded-full px-2.5 py-1 text-gray-600">
                  {filter}
                </span>
              ))}
            </div>
          )}
        </div>

        <MiniSection title="Risks" items={model.risks} columns={RISK_COLUMNS} />
        <MiniSection title="Action Items" items={model.actionItems} columns={ACTION_ITEM_COLUMNS} />
        <MiniSection title="Meetings" items={model.meetings} columns={MEETING_COLUMNS} />

        <div className="flex flex-col sm:flex-row gap-2 justify-end pt-2 border-t border-gray-100">
          <Button variant="outline" loading={downloading === 'csv'} disabled={!!downloading} onClick={() => handleDownload('csv')}>
            Download CSV
          </Button>
          <Button variant="outline" loading={downloading === 'excel'} disabled={!!downloading} onClick={() => handleDownload('excel')}>
            Download Excel
          </Button>
          <Button variant="primary" loading={downloading === 'pdf'} disabled={!!downloading} onClick={() => handleDownload('pdf')}>
            Download PDF
          </Button>
        </div>
      </div>
    </Modal>
  );
}
