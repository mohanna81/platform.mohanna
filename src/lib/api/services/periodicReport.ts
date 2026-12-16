import { apiClient } from '../client';

export interface PeriodicReportRiskRow {
  id: string;
  code?: string | null;
  title: string;
  category?: string;
  score: number;
  statusAsOf: string;
  closedAt?: string | null;
  mitigationSuccess?: number | null;
}

export interface PeriodicReportTriggeredRow {
  id: string;
  code?: string | null;
  title: string;
  score: number;
  triggerDates: string[];
  statusAtEnd: string;
}

export interface PeriodicReportRegisterRow {
  id: string;
  code?: string | null;
  title: string;
  likelihood: number;
  severity: number;
  score: number;
  statusAsOf: string;
  isCriticalNow: boolean;
  isTriggeredAsOf: boolean;
  mitigationSuccess: number | null;
  mitigation: {
    orgCount: number;
    applied: number;
    inProgress: number;
    notStarted: number;
    text: string;
    stageText?: string;
  };
}

export interface PeriodicReportModel {
  consortium: { id: string; name: string };
  period: { startDate: string; endDate: string };
  generatedAt: string;
  aboutConsortium: {
    name: string;
    description: string | null;
    totalPartnerOrganizations: number;
    typeBreakdown: { type: string; count: number }[];
    typeBreakdownSentence: string | null;
    facilitatorOnlyOrganizations: { id: string; name: string; organizationType: string | null }[];
    organizations: { id: string; name: string; organizationType: string | null }[];
    sentence: string;
  };
  riskStatus: {
    total: number;
    open: number;
    closed: number;
    triggered: number;
    opening: string;
    critical: { countAsOf: number; sentence: string; rows: PeriodicReportRiskRow[]; tableNote: string | null; pointer: string | null };
    closedSection: { countAsOf: number; closedDuringPeriod: number; sentence: string; rows: PeriodicReportRiskRow[]; tableNote: string | null; pointer: string | null };
    triggeredSection: { newDuringPeriod: number; stillTriggered: number; sentence: string; statusColumnLabel: string; rows: PeriodicReportTriggeredRow[] };
  };
  mitigation: {
    total: number;
    applied: number;
    inProgress: number;
    notStarted: number;
    sentence: string;
    sharing: { totalRisks: number; sharedTwoPlus: number; sharedThreePlus: number } | null;
    progressTable: { applied: number; inProgress: number; notStarted: number; total: number } | null;
  };
  meetings: {
    sentence: string;
    rows: { id: string; date: string | null; title: string; invitedOrganizations: string[]; inviteeCount: number }[];
  };
  actionItems: {
    sentence: string;
    assignedDuringPeriod: number;
    statusCounts: Record<string, number>;
    rows: { id: string; title: string; createdAt?: string | null; responsibleOrganizations: string[] | null; status: string }[];
  };
  register: {
    totalEligible: number;
    openRows: PeriodicReportRegisterRow[];
    closedRows: PeriodicReportRegisterRow[];
    placement: 'empty' | 'inline' | 'annex';
  };
  annexB: {
    included: boolean;
    label: string;
    meetings: { id: string; date: string | null; title: string; agenda: string | null; minutes: string | null }[];
  };
  internalNotes: string[];
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-04" -> "4 Dec 2026" (the backend's dates are UTC calendar days). */
export function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

/** Every trigger date for one risk, in one cell: "4 Dec 2026, 11 Dec 2026". */
export function formatTriggerDates(dates: string[]): string {
  return dates.map(formatShortDate).join(', ');
}

/** Invited organizations cell; a dash when no invitees were recorded. */
export function formatInvitedOrganizations(orgs: string[]): string {
  return orgs.length > 0 ? orgs.join(', ') : '—';
}

/** Responsible organizations cell: "Not assigned" only when the action has
 *  no assignees (null); a dash when assignees exist but none could be
 *  mapped to an organization (flagged in the internal notes). */
export function formatResponsibleOrganizations(orgs: string[] | null): string {
  if (orgs === null) return 'Not assigned';
  return orgs.length > 0 ? orgs.join(', ') : '—';
}

/** "Name (Type)", or just the name when no type was recorded. */
export function formatPartner(org: { name: string; organizationType: string | null }): string {
  return org.organizationType ? `${org.name} (${org.organizationType})` : org.name;
}

export interface GeneratePeriodicReportRequest {
  consortiumId: string;
  startDate: string;
  endDate: string;
}

export const periodicReportService = {
  async generate(request: GeneratePeriodicReportRequest) {
    return apiClient.post<{ success: boolean; data: PeriodicReportModel }>(
      '/periodic-report',
      request
    );
  },
};
