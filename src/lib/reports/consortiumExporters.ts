import * as XLSX from 'xlsx';
import { ConsortiumReportModel } from './consortiumReport';
import { RISK_COLUMNS, ACTION_ITEM_COLUMNS, MEETING_COLUMNS } from './columns';
import { ReportColumn } from './types';

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function fileStem(model: ConsortiumReportModel): string {
  const name = model.consortiumName.replace(/\s+/g, '_');
  const date = model.generatedAt.toISOString().slice(0, 10);
  return `${name}_Consortium_Report_${date}`;
}

function rowsFor<T>(items: T[], columns: ReportColumn<T>[]): Record<string, string>[] {
  return items.map((item) => {
    const row: Record<string, string> = {};
    for (const column of columns) row[column.label] = column.value(item);
    return row;
  });
}

export function exportConsortiumReportToExcel(model: ConsortiumReportModel) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rowsFor(model.risks, RISK_COLUMNS)), 'Risks');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rowsFor(model.actionItems, ACTION_ITEM_COLUMNS)), 'Action Items');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rowsFor(model.meetings, MEETING_COLUMNS)), 'Meetings');
  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  downloadBlob(blob, `${fileStem(model)}.xlsx`);
}

/** CSV has no notion of multiple tables in one file -- stacks the three
 *  sections with a header line each, the same way a human would flatten a
 *  multi-sheet workbook into one text file. */
export function exportConsortiumReportToCsv(model: ConsortiumReportModel) {
  const sections: Array<[string, Record<string, string>[]]> = [
    ['Risks', rowsFor(model.risks, RISK_COLUMNS)],
    ['Action Items', rowsFor(model.actionItems, ACTION_ITEM_COLUMNS)],
    ['Meetings', rowsFor(model.meetings, MEETING_COLUMNS)],
  ];
  const blocks = sections.map(([title, rows]) => {
    const csv = rows.length > 0 ? XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(rows)) : '(none)';
    return `${title}\n${csv}`;
  });
  const blob = new Blob([blocks.join('\n\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${fileStem(model)}.csv`);
}
