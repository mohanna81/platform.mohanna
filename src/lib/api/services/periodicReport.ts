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
    triggeredSection: { newDuringPeriod: number; stillTriggered: number; sentence: string; rows: PeriodicReportTriggeredRow[] };
  };
  mitigation: {
    total: number;
    applied: number;
    inProgress: number;
    notStarted: number;
    appliedDuringPeriod: number | null;
    sentence: string;
    sharingSentence: string | null;
    bands: { totalMeasures: number; exactlyTwo: number; exactlyThree: number; fourOrMore: number; sharedTotal: number } | null;
  };
  meetings: {
    sentence: string;
    rows: { id: string; date: string | null; title: string; invitedOrganizations: string[] }[];
  };
  actionItems: {
    sentence: string;
    assignedDuringPeriod: number;
    statusCounts: Record<string, number>;
    rows: { id: string; title: string; responsibleOrganizations: string[] | null; status: string }[];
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
