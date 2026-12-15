import * as XLSX from 'xlsx';
import { PeriodicReportModel, PeriodicReportRegisterRow, PeriodicReportRiskRow } from '@/lib/api/services/periodicReport';

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function fileStem(model: PeriodicReportModel): string {
  const name = model.consortium.name.replace(/\s+/g, '_');
  return `${name}_Periodic_Risk_Sharing_Report_${model.period.startDate}_to_${model.period.endDate}`;
}

function riskRows(rows: PeriodicReportRiskRow[]): Record<string, string | number>[] {
  return rows.map((r) => ({
    Risk: r.code ? `${r.title} (${r.code})` : r.title,
    Score: r.score,
    Status: r.statusAsOf,
    'Closed Date': r.closedAt || '',
    'Trigger Date': r.triggeredAt || '',
    'Mitigation Success': r.mitigationSuccess || '',
  }));
}

function registerRows(rows: PeriodicReportRegisterRow[]): Record<string, string | number>[] {
  return rows.map((r) => ({
    Risk: r.code ? `${r.title} (${r.code})` : r.title,
    Likelihood: r.likelihood,
    Severity: r.severity,
    Score: r.score,
    Status: r.statusAsOf,
    Critical: r.isCriticalNow ? 'Yes' : 'No',
    Triggered: r.isTriggeredAsOf ? 'Yes' : 'No',
    'Mitigation Success': r.mitigationSuccess || '',
    'Mitigation and Assignments': `${r.mitigation.text}; ${r.mitigation.stageText || ''}`,
  }));
}

function buildSummarySheet(model: PeriodicReportModel): XLSX.WorkSheet {
  const rows: (string | number)[][] = [
    ['Periodic Risk Sharing Report'],
    [model.consortium.name],
    [`Reporting period: ${model.period.startDate} to ${model.period.endDate}`],
    [],
    ['About the Consortium'],
    [model.aboutConsortium.sentence],
    [],
    ['Consortium Risk Status'],
    [model.riskStatus.opening],
    [model.riskStatus.critical.sentence],
    [model.riskStatus.closedSection.sentence],
    [model.riskStatus.triggeredSection.sentence],
    [],
    ['Mitigation and Shared Responsibilities'],
    [model.mitigation.sentence],
    ...(model.mitigation.sharingSentence ? [[model.mitigation.sharingSentence]] : []),
    [],
    ['Consortium Meetings'],
    [model.meetings.sentence],
    [],
    ['Action Item Status'],
    [model.actionItems.sentence],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = [{ wch: 90 }];
  return sheet;
}

export function exportPeriodicReportToExcel(model: PeriodicReportModel) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, buildSummarySheet(model), 'Summary');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(riskRows(model.riskStatus.critical.rows)), 'Critical Risks');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(riskRows(model.riskStatus.closedSection.rows)), 'Closed Risks');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(riskRows(model.riskStatus.triggeredSection.rows)), 'Triggered Risks');
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(model.meetings.rows.map((m) => ({ Date: m.date || '', 'Meeting Title': m.title, 'Invited Organizations': m.invitedOrganizations.join(', ') }))),
    'Meetings',
  );
  XLSX.utils.book_append_sheet(
    workbook,
    XLSX.utils.json_to_sheet(model.actionItems.rows.map((a) => ({ 'Action Item': a.title, 'Responsible Organization(s)': (a.responsibleOrganizations || []).join(', ') || 'Not assigned', Status: a.status }))),
    'Action Items',
  );
  if (model.register.openRows.length > 0 || model.register.closedRows.length > 0) {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(registerRows(model.register.openRows)), 'Register - Open');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(registerRows(model.register.closedRows)), 'Register - Closed');
  }
  if (model.annexB.included) {
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.json_to_sheet(model.annexB.meetings.map((m) => ({ Date: m.date || '', Title: m.title, Agenda: m.agenda || '', Minutes: m.minutes || '' }))),
      'Meeting Minutes',
    );
  }
  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  downloadBlob(blob, `${fileStem(model)}.xlsx`);
}

export function exportPeriodicReportToCsv(model: PeriodicReportModel) {
  const sections: Array<[string, Record<string, string | number>[]]> = [
    ['Critical Risks', riskRows(model.riskStatus.critical.rows)],
    ['Closed Risks', riskRows(model.riskStatus.closedSection.rows)],
    ['Triggered Risks', riskRows(model.riskStatus.triggeredSection.rows)],
    ['Meetings', model.meetings.rows.map((m) => ({ Date: m.date || '', 'Meeting Title': m.title, 'Invited Organizations': m.invitedOrganizations.join(', ') }))],
    ['Action Items', model.actionItems.rows.map((a) => ({ 'Action Item': a.title, 'Responsible Organization(s)': (a.responsibleOrganizations || []).join(', ') || 'Not assigned', Status: a.status }))],
    ['Register - Open Risks', registerRows(model.register.openRows)],
    ['Register - Closed Risks', registerRows(model.register.closedRows)],
  ];
  const blocks = sections.map(([title, rows]) => {
    const csv = rows.length > 0 ? XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(rows)) : '(none)';
    return `${title}\n${csv}`;
  });
  const summaryCsv = XLSX.utils.sheet_to_csv(buildSummarySheet(model));
  const blob = new Blob([`${summaryCsv}\n\n${blocks.join('\n\n')}`], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${fileStem(model)}.csv`);
}
