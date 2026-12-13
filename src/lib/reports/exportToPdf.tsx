import React from 'react';
import { pdf } from '@react-pdf/renderer';
import { ReportModel, REPORT_ENTITY_LABELS } from './types';
import ReportDocument from './pdf/ReportDocument';

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

/** Builds the themed, paginated PDF via @react-pdf/renderer and downloads
 *  it. Only ever called from a client-side click handler, never at module
 *  load/SSR time, so pdf()'s Node/browser dual runtime never hits an SSR
 *  code path here. */
export async function exportReportToPdf<T>(model: ReportModel<T>) {
  const label = REPORT_ENTITY_LABELS[model.type].plural.replace(/\s+/g, '_');
  const date = model.generatedAt.toISOString().slice(0, 10);
  const blob = await pdf(<ReportDocument model={model} />).toBlob();
  downloadBlob(blob, `${label}_Report_${date}.pdf`);
}
