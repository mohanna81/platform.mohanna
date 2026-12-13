import * as XLSX from 'xlsx';
import { ReportModel, REPORT_ENTITY_LABELS } from './types';

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function safeFileStem<T>(model: ReportModel<T>): string {
  const label = REPORT_ENTITY_LABELS[model.type].plural.replace(/\s+/g, '_');
  const date = model.generatedAt.toISOString().slice(0, 10);
  return `${label}_Report_${date}`;
}

function buildSheet<T>(model: ReportModel<T>): XLSX.WorkSheet {
  const rows = model.items.map((item) => {
    const row: Record<string, string> = {};
    for (const column of model.columns) {
      row[column.label] = column.value(item);
    }
    return row;
  });
  const sheet = XLSX.utils.json_to_sheet(rows);
  sheet['!cols'] = model.columns.map((c) => ({ wch: Math.max(14, Math.min(50, c.label.length + 6)) }));
  return sheet;
}

function buildSummarySheet<T>(model: ReportModel<T>): XLSX.WorkSheet {
  const rows: (string | number)[][] = [
    ['Executive Summary'],
    [model.briefing],
    [],
    ['Metric', 'Value'],
    ...model.statTiles.map((tile) => [tile.label, tile.value]),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = [{ wch: 20 }, { wch: 80 }];
  return sheet;
}

/** Writes a real .xlsx file -- same xlsx library and json_to_sheet/book
 *  pattern already used by src/lib/utils/exportExcel.ts for the Shared
 *  Risks export button, kept as a separate module since that file's own
 *  helpers (riskToRow/downloadWorkbook) are private to its one feature. */
export function exportReportToExcel<T>(model: ReportModel<T>) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, buildSummarySheet(model), 'Summary');
  XLSX.utils.book_append_sheet(workbook, buildSheet(model), REPORT_ENTITY_LABELS[model.type].plural.slice(0, 31));
  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  downloadBlob(blob, `${safeFileStem(model)}.xlsx`);
}

export function exportReportToCsv<T>(model: ReportModel<T>) {
  const summaryCsv = XLSX.utils.sheet_to_csv(buildSummarySheet(model));
  const dataCsv = XLSX.utils.sheet_to_csv(buildSheet(model));
  const blob = new Blob([`${summaryCsv}\n\n${dataCsv}`], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${safeFileStem(model)}.csv`);
}
