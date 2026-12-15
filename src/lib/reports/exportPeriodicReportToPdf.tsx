import React from 'react';
import { pdf } from '@react-pdf/renderer';
import { PeriodicReportModel } from '@/lib/api/services/periodicReport';
import PeriodicReportDocument from './pdf/PeriodicReportDocument';

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function exportPeriodicReportToPdf(model: PeriodicReportModel) {
  const name = model.consortium.name.replace(/\s+/g, '_');
  const blob = await pdf(<PeriodicReportDocument model={model} />).toBlob();
  downloadBlob(blob, `${name}_Periodic_Risk_Sharing_Report_${model.period.startDate}_to_${model.period.endDate}.pdf`);
}
