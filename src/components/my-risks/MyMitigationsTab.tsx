'use client';

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useAuth } from '@/lib/auth/AuthContext';
import { risksService, Risk } from '@/lib/api/services/risks';
import { fetchConsortiaByRole } from '@/lib/api/services/consortia';
import MitigationTracker from '@/components/risk-review/MitigationTracker';
import Dropdown from '@/components/common/Dropdown';
import { getConsortiumLifecycle } from '@/lib/utils/consortiumLifecycle';

const ORG_FILTER_OPTIONS = [
  { value: 'all', label: 'All Organizations' },
  { value: 'mine', label: 'My Organization' },
];

const IDENTIFIED_FILTER_OPTIONS = [
  { value: 'all', label: 'All Risks' },
  { value: 'mine', label: 'My Organization Identified Risk' },
];

export default function MyMitigationsTab({
  targetRiskId,
  targetMeasure,
  targetOrgId,
}: {
  targetRiskId?: string | null;
  targetMeasure?: number | null;
  // Which organization's measure to highlight -- only meaningful for a
  // Facilitator, whose view below shows every organization's measures at
  // once, unlike an Organization User who only ever sees their own.
  targetOrgId?: string | null;
} = {}) {
  const { user } = useAuth();
  const isFacilitator = user?.role === 'Facilitator';
  const isOrgUser = user?.role === 'Organization User';
  const [risks, setRisks] = useState<Risk[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedRisk, setExpandedRisk] = useState<string | null>(null);
  const [orgFilter, setOrgFilter] = useState<'all' | 'mine'>('all');
  // Organization User-only: narrows the list down to risks their own org
  // actually submitted, as opposed to one they were merely later assigned
  // a mitigation role on (same distinction as My Risks' status tabs).
  const [identifiedFilter, setIdentifiedFilter] = useState<'all' | 'mine'>('all');
  const [myConsortia, setMyConsortia] = useState<{ _id: string; name: string }[]>([]);
  const [consortiumFilter, setConsortiumFilter] = useState<string>('all');
  const highlightedCardRef = useRef<HTMLDivElement | null>(null);

  const touchesOwnOrg = useCallback((risk: Risk) => {
    const orgId = user?.organizationId;
    const result = orgId
      ? (risk.orgRoles || []).some(r => String(r.organization?._id || (r.organization as unknown as string)) === String(orgId))
      : false;
    // TEMP DEBUG — remove after diagnosing the "My Organization" filter bug
    console.debug('[touchesOwnOrg]', {
      riskId: risk._id,
      riskTitle: risk.title,
      myOrgId: orgId,
      riskOrgRoleIds: (risk.orgRoles || []).map(r => r.organization?._id || r.organization),
      result,
    });
    return result;
  }, [user?.organizationId]);

  const fetchApprovedRisks = useCallback(async () => {
    setLoading(true);
    try {
      if (isFacilitator) {
        // Facilitators oversee every organization in their own consortia —
        // not every organization on the platform — so "All Organizations"
        // here means all organizations within the consortium(s) this
        // facilitator belongs to. Risks touching their own organization
        // (they also belong to one, same as an Organization User) are
        // sorted first since that's the org they're most likely acting on.
        const res = await risksService.getRisksByStatus('Approved');
        const all: Risk[] = Array.isArray(res.data?.data)
          ? res.data.data
          : Array.isArray(res.data)
          ? (res.data as unknown as Risk[])
          : [];
        // A risk can carry only org-specific measures (orgRoles[].measures[])
        // with the legacy mitigationMeasures text left blank -- checking just
        // that legacy field silently dropped such risks from the Facilitator
        // list entirely, same root cause as MitigationTracker returning null
        // for them.
        const withMeasures = all.filter(risk =>
          !!risk.mitigationMeasures?.trim() ||
          (risk.orgRoles || []).some(r => {
            const measures = (r as unknown as { measures?: string[] }).measures?.filter(m => m?.trim()) || [];
            return measures.length > 0 || r.role?.trim();
          })
        );

        const myConsortiumIds = new Set((user?.consortia || []).map(String));
        const inMyConsortia = myConsortiumIds.size > 0
          ? withMeasures.filter(risk =>
              (risk.consortium || []).some(c => myConsortiumIds.has(String(c._id))))
          : withMeasures;

        const orgId = user?.organizationId;
        const sorted = orgId
          ? [...inMyConsortia].sort((a, b) => Number(touchesOwnOrg(b)) - Number(touchesOwnOrg(a)))
          : inMyConsortia;

        setRisks(sorted);
        return;
      }

      const orgId = user?.organizationId;
      if (!orgId) { setLoading(false); return; }

      // Fetch all risks assigned to this org via orgRoles
      const res = await risksService.getRisksByOrgRole(orgId);
      const all: Risk[] = Array.isArray(res.data?.data)
        ? res.data.data
        : Array.isArray(res.data)
        ? (res.data as unknown as Risk[])
        : [];

      // Keep only approved risks that have at least one measure assigned to this org
      const mine = all.filter(risk => {
        if (risk.status !== 'Approved') return false;
        return (risk.orgRoles || []).some(r => {
          const rId = r.organization?._id || (r.organization as unknown as string);
          if (String(rId) !== String(orgId)) return false;
          const measures = (r as unknown as { measures?: string[] }).measures?.filter(m => m?.trim()) || [];
          return measures.length > 0 || r.role?.trim();
        });
      });

      setRisks(mine);
    } catch (err) {
      console.error('[MyMitigationsTab] fetch failed:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.organizationId, user?.consortia, isFacilitator, touchesOwnOrg]);

  useEffect(() => { fetchApprovedRisks(); }, [fetchApprovedRisks]);

  // Facilitators/Organization Users assigned to more than one consortium
  // get an extra dropdown to narrow the list down to a single consortium
  // instead of seeing all of theirs combined.
  useEffect(() => {
    if ((!isFacilitator && !isOrgUser) || !user) return;
    fetchConsortiaByRole(user)
      .then(list => setMyConsortia(list.map(c => ({ _id: c._id, name: c.name }))))
      .catch(err => console.error('[MyMitigationsTab] fetch consortia failed:', err));
  }, [isFacilitator, isOrgUser, user]);

  // TEMP DEBUG — remove after diagnosing the "My Organization" filter bug
  useEffect(() => {
    console.debug('[MyMitigationsTab] user', { id: user?.id, role: user?.role, organizationId: user?.organizationId });
  }, [user]);

  // Whether this Organization User's own org is one of the risk's actual
  // submitting organizations (risk.organization) -- distinct from
  // orgRoles, which is how this risk ended up in their list at all even
  // when a Facilitator assigned them a mitigation role on another org's
  // risk.
  const identifiedByOwnOrg = useCallback((risk: Risk) => {
    const orgId = user?.organizationId;
    if (!orgId) return false;
    return (risk.organization || []).some(o => String((o as unknown as { _id?: string; id?: string })._id || (o as unknown as { id?: string }).id) === String(orgId));
  }, [user?.organizationId]);

  // Facilitators can narrow the (consortium-wide) list down to just the
  // organization they belong to; Organization Users can narrow down to
  // just the risks their own org identified/submitted, as opposed to ones
  // they were merely assigned a mitigation role on. Both Facilitators and
  // Organization Users can narrow down to a single consortium when they
  // belong to more than one.
  const displayedRisks = useMemo(() => {
    let result = risks;
    if ((isFacilitator || isOrgUser) && consortiumFilter !== 'all') {
      result = result.filter(risk => (risk.consortium || []).some(c => String(c._id) === consortiumFilter));
    }
    if (isFacilitator && orgFilter === 'mine') result = result.filter(touchesOwnOrg);
    if (isOrgUser && identifiedFilter === 'mine') result = result.filter(identifiedByOwnOrg);
    return result;
  }, [risks, isFacilitator, isOrgUser, orgFilter, identifiedFilter, consortiumFilter, touchesOwnOrg, identifiedByOwnOrg]);

  // Auto-expand and scroll to the risk referenced by a notification deep link
  useEffect(() => {
    if (!targetRiskId || risks.length === 0) return;
    const match = risks.some(r => r._id === targetRiskId);
    if (!match) return;
    setExpandedRisk(targetRiskId);
  }, [targetRiskId, risks]);

  useEffect(() => {
    if (!targetRiskId || expandedRisk !== targetRiskId) return;
    const timer = setTimeout(() => {
      highlightedCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
    return () => clearTimeout(timer);
  }, [targetRiskId, expandedRisk]);

  // Derive consortiumId for a risk
  const getConsortiumId = (risk: Risk): string => {
    const c = (risk.consortium || [])[0];
    if (!c) return '';
    return typeof c === 'object' ? (c as unknown as { _id?: string })._id || '' : String(c);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <div className="flex flex-col items-center gap-3 text-gray-500">
          <div className="w-8 h-8 border-2 border-[#2a9d8f] border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Loading mitigations…</span>
        </div>
      </div>
    );
  }

  // Kept visible regardless of risk count (rather than being gated on
  // risks.length > 0) so the filter doesn't pop in/out as the underlying
  // list loads or empties out under the current filter combination --
  // that disappear-reappear behavior was confusing to rely on.
  const orgFilterDropdown = isFacilitator && (
    <Dropdown
      options={ORG_FILTER_OPTIONS}
      value={orgFilter}
      onChange={value => setOrgFilter(value as 'all' | 'mine')}
      size="sm"
      className="w-full min-w-0 sm:w-auto sm:min-w-[180px] sm:max-w-[220px] bg-white"
    />
  );

  const identifiedFilterDropdown = isOrgUser && (
    <Dropdown
      options={IDENTIFIED_FILTER_OPTIONS}
      value={identifiedFilter}
      onChange={value => setIdentifiedFilter(value as 'all' | 'mine')}
      size="sm"
      className="w-full min-w-0 sm:w-auto sm:min-w-[200px] sm:max-w-[260px] bg-white"
    />
  );

  const consortiumFilterDropdown = (isFacilitator || isOrgUser) && myConsortia.length > 1 && (
    <Dropdown
      options={[
        { value: 'all', label: 'All Consortiums' },
        ...myConsortia.map(c => ({ value: c._id, label: c.name })),
      ]}
      value={consortiumFilter}
      onChange={value => setConsortiumFilter(value)}
      size="sm"
      className="w-full min-w-0 sm:w-auto sm:min-w-[180px] sm:max-w-[220px] bg-white"
    />
  );

  const hasFilters = !!(orgFilterDropdown || identifiedFilterDropdown || consortiumFilterDropdown);
  const filterRow = hasFilters && (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      {risks.length > 0 && (
        <p className="text-sm text-gray-500">
          {displayedRisks.length} approved risk{displayedRisks.length !== 1 ? 's' : ''} with mitigation measures
          {isFacilitator
            ? orgFilter === 'mine' ? ' assigned to your organization.' : '.'
            : ' assigned to your organization.'}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto sm:ml-auto">
        {consortiumFilterDropdown}
        {identifiedFilterDropdown}
        {orgFilterDropdown}
      </div>
    </div>
  );

  if (risks.length === 0) {
    return (
      <div className="space-y-4">
        {filterRow}
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center mb-4">
            <svg className="w-7 h-7 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
          </div>
          <p className="text-gray-600 font-medium">No mitigation measures assigned yet</p>
          <p className="text-gray-400 text-sm mt-1">
            {isFacilitator
              ? 'Approved risks with mitigation measures will appear here.'
              : 'Approved risks with measures assigned to your organization will appear here.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {filterRow}

      {displayedRisks.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <p className="text-gray-600 font-medium">No mitigation measures for your organization</p>
          <p className="text-gray-400 text-sm mt-1">
            {isOrgUser && identifiedFilter === 'mine'
              ? 'Switch to "All Risks" to see the full list.'
              : 'Switch to "All Organizations" to see the full list.'}
          </p>
        </div>
      )}

      {displayedRisks.map(risk => {
        const isExpanded = expandedRisk === risk._id;
        const isTarget = targetRiskId === risk._id;
        const consortiumId = getConsortiumId(risk);
        const consortiumObj = (risk.consortium || [])[0] as unknown as { status?: string; closedAt?: string | null } | undefined;
        const isAdminRole = user?.role === 'Admin' || user?.role === 'Super_user';
        const consortiumWritable = isAdminRole || !getConsortiumLifecycle(consortiumObj || {}).isExpired;
        const orgRoles = (risk.orgRoles || []) as unknown as Array<{
          organization: { _id: string; name: string };
          role?: string;
          measures?: string[];
        }>;

        return (
          <div
            key={risk._id}
            ref={isTarget ? highlightedCardRef : undefined}
            className={`bg-white rounded-2xl border shadow-sm overflow-hidden transition-shadow ${
              isTarget ? 'border-[#2a9d8f] ring-2 ring-[#2a9d8f]/40' : 'border-gray-200'
            }`}
          >
            {/* Risk header — click to expand */}
            <button
              type="button"
              className="w-full flex items-start gap-4 px-5 py-4 text-left hover:bg-gray-50 transition-colors"
              onClick={() => setExpandedRisk(isExpanded ? null : risk._id)}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className="text-base font-semibold text-gray-900 leading-snug">{risk.title}</span>
                  {risk.triggerStatus === 'Triggered' && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 border border-red-200">
                      TRIGGERED
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                  <span className="capitalize">{risk.category?.replace('_', ' / ')}</span>
                  {risk.consortium?.length > 0 && (
                    <>
                      <span>·</span>
                      <span>{(risk.consortium as unknown as Array<{name?: string}>).map(c => c.name).filter(Boolean).join(', ')}</span>
                    </>
                  )}
                </div>
              </div>
              <svg
                className={`w-5 h-5 text-gray-400 flex-shrink-0 mt-0.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                fill="none" stroke="currentColor" viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {/* Expanded: mitigation tracker */}
            {isExpanded && (
              <div className="px-5 pb-5 border-t border-gray-100">
                {risk.mitigationMeasures?.trim() && (
                  <div className="mt-4 bg-green-50/60 border border-green-100 rounded-xl p-4 mb-1">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1">Mitigation Measure</p>
                    <p className="text-sm text-gray-700 leading-relaxed">{risk.mitigationMeasures}</p>
                  </div>
                )}
                <MitigationTracker
                  riskId={risk._id}
                  riskTitle={risk.title}
                  mitigationMeasures={risk.mitigationMeasures}
                  orgRoles={orgRoles}
                  organizationId={isFacilitator ? undefined : user?.organizationId}
                  consortiumId={consortiumId}
                  canUpdate={true}
                  consortiumWritable={consortiumWritable}
                  isFacilitator={isFacilitator}
                  highlightMeasureIndex={isTarget ? targetMeasure ?? null : null}
                  highlightOrgId={isTarget ? targetOrgId ?? null : null}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
