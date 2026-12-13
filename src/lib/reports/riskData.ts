import { risksService, Risk } from '@/lib/api/services/risks';
import type { AuthUser } from '@/lib/auth/AuthContext';

const getEntityId = (value: unknown): string => {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    const v = value as { _id?: string; id?: string };
    if (typeof v._id === 'string') return v._id;
    if (typeof v.id === 'string') return v.id;
  }
  return '';
};

// Every status a Facilitator reviews, same set Risk Review itself fetches,
// plus 'Closed' -- a report is exactly the place historical/closed risks
// belong, and getRisksByStatus already scopes non-Approved statuses to the
// requester server-side, so this needs no backend change. Draft is
// deliberately excluded: Facilitators never see another org's Draft risk
// anywhere else in the app either.
const FACILITATOR_RISK_STATUSES = ['Pending', 'Approved', 'Rejected', 'Closed'] as const;

/** Every risk visible to this Facilitator across their consortia, narrowed
 *  by the header's global consortium filter -- mirrors the same fetch/scope
 *  pattern already used by risk-review/page.tsx and DashboardStatsGrid.tsx. */
export async function fetchFacilitatorRisks(user: AuthUser, effectiveConsortiumIds: string[]): Promise<Risk[]> {
  const responses = await Promise.all(
    FACILITATOR_RISK_STATUSES.map((status) => risksService.getRisksByStatus(status))
  );

  const userConsortiaIds = (user.consortia || []).map(String);

  const risks: Risk[] = [];
  const seen = new Set<string>();
  for (const response of responses) {
    if (!response.data?.success || !Array.isArray(response.data?.data)) continue;
    for (const risk of response.data.data) {
      if (seen.has(risk._id)) continue;
      const riskConsortiumIds = Array.isArray(risk.consortium)
        ? risk.consortium.map((c) => getEntityId(c)).filter(Boolean)
        : [];
      const inUserConsortia = riskConsortiumIds.some((id) => userConsortiaIds.includes(id));
      if (!inUserConsortia) continue;
      if (!riskConsortiumIds.some((id) => effectiveConsortiumIds.includes(id))) continue;
      seen.add(risk._id);
      risks.push(risk);
    }
  }
  return risks;
}

export function riskHighPriority(risk: Risk): boolean {
  const likelihood = parseInt(risk.likelihood || '0') || 0;
  const severity = parseInt(risk.severity || '0') || 0;
  return likelihood * severity >= 10;
}

export function riskConsortiumNames(risk: Risk): string {
  return Array.isArray(risk.consortium) ? risk.consortium.map((c) => c.name).filter(Boolean).join(', ') : '';
}

export function riskOrganizationNames(risk: Risk): string {
  return Array.isArray(risk.organization) ? risk.organization.map((o) => o.name).filter(Boolean).join(', ') : '';
}
