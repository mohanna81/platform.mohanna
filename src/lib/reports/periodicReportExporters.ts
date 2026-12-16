import * as XLSX from 'xlsx';
import {
  PeriodicReportModel,
  PeriodicReportRegisterRow,
  PeriodicReportRiskRow,
  PeriodicReportTriggeredRow,
  formatPartner,
  formatTriggerDates,
  formatInvitedOrganizations,
  formatResponsibleOrganizations,
} from '@/lib/api/services/periodicReport';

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
    'Mitigation Success': r.mitigationSuccess || '',
  }));
}

function triggeredRows(rows: PeriodicReportTriggeredRow[], statusColumnLabel: string): Record<string, string | number>[] {
  return rows.map((r) => ({
    Risk: r.code ? `${r.title} (${r.code})` : r.title,
    'Trigger Date(s)': formatTriggerDates(r.triggerDates),
    [statusColumnLabel]: r.statusAtEnd,
  }));
}

function mitigationProgressRows(model: PeriodicReportModel): Record<string, string | number>[] {
  const t = model.mitigation.progressTable;
  return t ? [{ Applied: t.applied, 'In Progress': t.inProgress, 'Not Started': t.notStarted, Total: t.total }] : [];
}

function meetingRows(model: PeriodicReportModel): Record<string, string | number>[] {
  return model.meetings.rows.map((m) => ({
    Date: m.date || '',
    'Meeting Title': m.title,
    'Invited Organizations': formatInvitedOrganizations(m.invitedOrganizations),
  }));
}

function actionRows(model: PeriodicReportModel): Record<string, string | number>[] {
  return model.actionItems.rows.map((a) => ({
    'Action Item': a.title,
    Created: a.createdAt || '',
    'Responsible Organization(s)': formatResponsibleOrganizations(a.responsibleOrganizations),
    Status: a.status,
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
    ...(model.aboutConsortium.typeBreakdownSentence ? [[model.aboutConsortium.typeBreakdownSentence]] : []),
    ...(model.aboutConsortium.description ? [[model.aboutConsortium.description]] : []),
    ...model.aboutConsortium.organizations.map((org) => [`- ${formatPartner(org)}`]),
    [],
    ['Consortium Risk Status'],
    [model.riskStatus.opening],
    [model.riskStatus.critical.sentence],
    [model.riskStatus.closedSection.sentence],
    [model.riskStatus.triggeredSection.sentence],
    [],
    ['Mitigation and Shared Responsibilities'],
    [model.mitigation.sentence],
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

/** Mirrors the PDF's "no empty tables" rule -- a sheet with zero rows (and
 *  so no inferable headers) never gets appended at all. */
function appendSheetIfNonEmpty(workbook: XLSX.WorkBook, rows: Record<string, string | number>[], sheetName: string) {
  if (rows.length === 0) return;
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), sheetName);
}

export function exportPeriodicReportToExcel(model: PeriodicReportModel) {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, buildSummarySheet(model), 'Summary');
  appendSheetIfNonEmpty(workbook, riskRows(model.riskStatus.critical.rows), 'Critical Risks');
  appendSheetIfNonEmpty(workbook, riskRows(model.riskStatus.closedSection.rows), 'Closed Risks');
  appendSheetIfNonEmpty(workbook, triggeredRows(model.riskStatus.triggeredSection.rows, model.riskStatus.triggeredSection.statusColumnLabel), 'Triggered Risks');
  appendSheetIfNonEmpty(workbook, mitigationProgressRows(model), 'Mitigation Progress');
  appendSheetIfNonEmpty(workbook, meetingRows(model), 'Meetings');
  appendSheetIfNonEmpty(workbook, actionRows(model), 'Action Item Status');
  appendSheetIfNonEmpty(workbook, registerRows(model.register.openRows), 'Register - Open');
  appendSheetIfNonEmpty(workbook, registerRows(model.register.closedRows), 'Register - Closed');
  if (model.annexB.included) {
    appendSheetIfNonEmpty(
      workbook,
      model.annexB.meetings.map((m) => ({ Date: m.date || '', Title: m.title, Agenda: m.agenda || '', Minutes: m.minutes || '' })),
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
    ['Triggered Risks', triggeredRows(model.riskStatus.triggeredSection.rows, model.riskStatus.triggeredSection.statusColumnLabel)],
    ['Mitigation Implementation Progress', mitigationProgressRows(model)],
    ['Meetings', meetingRows(model)],
    ['Action Item Status', actionRows(model)],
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
