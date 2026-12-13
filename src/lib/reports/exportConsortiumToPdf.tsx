import React from 'react';
import { pdf } from '@react-pdf/renderer';
import { ConsortiumReportModel } from './consortiumReport';
import ConsortiumReportDocument from './pdf/ConsortiumReportDocument';

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function exportConsortiumReportToPdf(model: ConsortiumReportModel) {
  const name = model.consortiumName.replace(/\s+/g, '_');
  const date = model.generatedAt.toISOString().slice(0, 10);
  const blob = await pdf(<ConsortiumReportDocument model={model} />).toBlob();
  downloadBlob(blob, `${name}_Consortium_Report_${date}.pdf`);
}
