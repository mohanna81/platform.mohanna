import React, { useState } from 'react';
import Modal from '@/components/common/Modal';
import Button from '@/components/common/Button';
import { ReportModel, REPORT_ENTITY_LABELS } from '@/lib/reports/types';
import { exportReportToExcel, exportReportToCsv } from '@/lib/reports/exporters';
import { exportReportToPdf } from '@/lib/reports/exportToPdf';
import { showToast } from '@/lib/utils/toast';

interface ReportPreviewModalProps<T> {
  isOpen: boolean;
  onClose: () => void;
  model: ReportModel<T> | null;
}

export default function ReportPreviewModal<T>({ isOpen, onClose, model }: ReportPreviewModalProps<T>) {
  const [downloading, setDownloading] = useState<'pdf' | 'excel' | 'csv' | null>(null);

  if (!model) return null;
  const label = REPORT_ENTITY_LABELS[model.type];

  const handleDownload = async (format: 'pdf' | 'excel' | 'csv') => {
    setDownloading(format);
    try {
      if (format === 'pdf') await exportReportToPdf(model);
      else if (format === 'excel') exportReportToExcel(model);
      else exportReportToCsv(model);
    } catch (error) {
      console.error(`Error exporting ${format} report:`, error);
      showToast.error(`Failed to generate the ${format.toUpperCase()} file`);
    } finally {
      setDownloading(null);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`${model.isCombined ? label.plural : label.singular} Report`} size="2xl">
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
          <div className="flex items-center justify-between">
            <div>
              <p className="text-base font-semibold text-[#0b1320]">
                {model.items.length} {model.items.length === 1 ? label.singular : label.plural}
              </p>
              <p className="text-xs text-gray-500 mt-0.5">
                Generated {model.generatedAt.toLocaleString()} by {model.generatedBy}
              </p>
            </div>
          </div>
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

        <div className="border border-gray-200 rounded-xl overflow-hidden">
          <div className="max-h-[320px] overflow-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 sticky top-0 z-10">
                <tr>
                  {model.columns.map((column) => (
                    <th key={column.key} className="px-3 py-2 text-left font-semibold text-gray-700 whitespace-nowrap">
                      {column.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {model.items.map((item, index) => (
                  <tr key={index} className="border-t border-gray-100">
                    {model.columns.map((column) => (
                      <td key={column.key} className="px-3 py-2 text-gray-700 max-w-[220px] truncate" title={column.value(item)}>
                        {column.value(item) || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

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
