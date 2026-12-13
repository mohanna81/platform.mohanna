import React, { useEffect, useState, useCallback, useRef } from 'react';
import { risksService, Risk } from '@/lib/api/services/risks';
import RiskDetailsDrawer from './RiskDetailsDrawer';
import NewRiskModal from './NewRiskModal';
import { showToast } from '@/lib/utils/toast';
import RotatingMessageLoader from '@/components/common/RotatingMessageLoader';
import RiskAuditModal from '@/components/common/RiskAuditModal';
import Dropdown from '@/components/common/Dropdown';
import MeasureLines from '@/components/common/MeasureLines';
import { useAuth } from '@/lib/auth/AuthContext';
import { useConsortium } from '@/lib/context/ConsortiumContext';

const getOrgId = (org?: { _id?: string; id?: string } | null) => org?._id || org?.id;

const getConsortiumNames = (consortium: unknown) => {
  if (!Array.isArray(consortium)) return '';
  return consortium.map((c: { name?: string } | string) =>
    typeof c === 'object' && c !== null && 'name' in c ? c.name : String(c)
  ).filter(Boolean).join(', ');
};

// ── Helpers ───────────────────────────────────────────────────────────────────
const statusStyle: Record<string, { badge: string; card: string }> = {
  Rejected: { badge: 'bg-red-100 text-red-700 border border-red-200',    card: 'border-red-200 bg-red-50/30' },
  Approved: { badge: 'bg-green-100 text-green-700 border border-green-200', card: 'border-gray-200' },
  Pending:  { badge: 'bg-yellow-100 text-yellow-700 border border-yellow-200', card: 'border-yellow-100' },
  Draft:    { badge: 'bg-gray-100 text-gray-500 border border-gray-200',  card: 'border-gray-200' },
};

const DetailRow = ({ label, value }: { label: string; value?: string }) =>
  value ? (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1">{label}</p>
      <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap break-words">{value}</p>
    </div>
  ) : null;

// ── Risk card ─────────────────────────────────────────────────────────────────
const RiskCard: React.FC<{
  risk: Risk;
  onViewDetails: () => void;
  onEdit?: () => void;
  userRole?: string;
  isOwned?: boolean;
  isTarget?: boolean;
  onToggleTrigger?: (riskId: string, isCurrentlyTriggered: boolean) => void;
  canViewAudit?: boolean;
}> = ({ risk, onViewDetails, onEdit, userRole, isOwned, isTarget, onToggleTrigger, canViewAudit = true }) => {
  const [auditOpen, setAuditOpen] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const styles = statusStyle[risk.status] || statusStyle.Draft;
  // My Risks treats a Facilitator exactly like an Organization User here --
  // they can revise their own Draft or Rejected submission, but once it's
  // Pending/Approved/Closed it's out of their hands from this page. To edit
  // an Approved risk (add org roles, assign an owner, etc.) a Facilitator
  // goes back to Risk Review, which has its own full, unrestricted edit
  // modal -- this page never offers that shortcut.
  const canEdit = onEdit && (risk.status === 'Draft' || risk.status === 'Rejected');
  const isTriggered = risk.triggerStatus === 'Triggered';
  // Owning-org Organization Users can trigger/un-trigger an Approved risk
  // even though they can no longer edit its content once it leaves Draft.
  const canTrigger = onToggleTrigger && userRole === 'Organization User' && isOwned && risk.status === 'Approved';

  useEffect(() => {
    if (isTarget && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [isTarget]);

  return (
    <>
      <div
        ref={cardRef}
        className={`bg-white border rounded-2xl shadow-sm hover:shadow-md transition-shadow mb-4 overflow-hidden ${styles.card} ${isTarget ? 'ring-2 ring-[#2a9d8f]/40' : ''}`}
      >

        {/* ── Card header ── */}
        <div className="px-6 pt-5 pb-4 border-b border-gray-100">
          <div className="flex flex-wrap items-start justify-between gap-3">
            {/* Title + code */}
            <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
              <h3 className="text-[15px] font-bold text-gray-900 leading-snug">{risk.title}</h3>
              {risk.code && (
                <span className="shrink-0 text-[11px] font-semibold bg-gray-100 text-gray-500 px-2 py-0.5 rounded-md">
                  {risk.code}
                </span>
              )}
            </div>
            {/* Status + consortium badges */}
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${styles.badge}`}>
                {risk.status}
              </span>
              {risk.consortium && Array.isArray(risk.consortium) && risk.consortium.length > 0 && (
                <span className="text-[11px] font-semibold bg-teal-50 text-teal-700 border border-teal-100 px-2.5 py-0.5 rounded-full">
                  {getConsortiumNames(risk.consortium)}
                </span>
              )}
              {risk.ownerOrganizations && risk.ownerOrganizations.length > 0 && (
                <span className="text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100 px-2.5 py-0.5 rounded-full">
                  Owner: {risk.ownerOrganizations.map((o) => o.name).filter(Boolean).join(', ')}
                </span>
              )}
              {isTriggered && (
                <span className="flex items-center gap-1 text-[11px] font-semibold bg-red-100 text-red-800 border border-red-200 px-2.5 py-0.5 rounded-full">
                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                  TRIGGERED
                </span>
              )}
            </div>
          </div>

          {/* Meta row */}
          <div className="flex flex-wrap gap-4 mt-2.5 text-xs text-gray-400">
            <span className="flex items-center gap-1.5">
              <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
              </svg>
              {risk.createdAt?.slice(0, 10)}
            </span>
            {risk.category && (
              <span className="flex items-center gap-1.5">
                <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"/>
                </svg>
                {risk.category}
              </span>
            )}
          </div>
        </div>

        {/* ── Card body ── */}
        <div className="px-6 py-4 space-y-4">
          <DetailRow label="Risk Statement" value={risk.statement} />
          <DetailRow label="Trigger Indicator" value={risk.triggerIndicator} />
          {(risk as unknown as { mitigationMeasures?: string }).mitigationMeasures && (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1">Mitigation Measures</p>
              <MeasureLines value={(risk as unknown as { mitigationMeasures?: string }).mitigationMeasures} />
            </div>
          )}

          {/* Triggered alert -- same wording/style as the Facilitator's Risk
              Review card */}
          {isTriggered && (
            <div className="flex items-center gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              <svg className="w-6 h-6 text-red-600 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <div>
                <p className="font-semibold text-red-900 mb-0.5">Risk Triggered</p>
                <p className="text-sm text-red-800">This risk has been triggered and requires immediate attention!</p>
              </div>
            </div>
          )}

          {/* Rejection reason banner */}
          {risk.status === 'Rejected' && risk.rejectionReason && (
            <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
              <svg className="w-4 h-4 text-red-500 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
              </svg>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-red-500 mb-0.5">Rejection Reason</p>
                <p className="text-sm text-red-700 leading-relaxed">{risk.rejectionReason}</p>
              </div>
            </div>
          )}
        </div>

        {/* ── Card footer ── */}
        <div className="px-6 py-3 bg-gray-50 border-t border-gray-100 flex items-center justify-end gap-2">
          {canViewAudit && (
            <button
              title="View audit trail"
              onClick={() => setAuditOpen(true)}
              className="p-1.5 rounded-lg text-gray-400 hover:text-[#2a9d8f] hover:bg-teal-50 transition cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
              </svg>
            </button>
          )}
          <button
            className="border border-gray-200 bg-white rounded-lg px-4 py-1.5 text-xs font-semibold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
            onClick={onViewDetails}
          >
            View Details
          </button>
          {canEdit && (
            <button
              className="bg-[#FBBF77] hover:bg-[#f9b15c] text-[#0b1320] rounded-lg px-4 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5"
              onClick={onEdit}
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/>
              </svg>
              {risk.status === 'Rejected' ? 'Edit & Re-submit' : 'Edit'}
            </button>
          )}
          {canTrigger && (
            // Same wording/styling as the Facilitator's Activate/Deactivate
            // button on the Risk Review card.
            <button
              className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                isTriggered
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : 'border border-blue-200 text-blue-700 hover:bg-blue-50'
              }`}
              onClick={() => onToggleTrigger!(risk._id, isTriggered)}
            >
              {isTriggered ? (
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728L5.636 5.636m12.728 12.728L18.364 5.636M5.636 18.364l12.728-12.728" />
                </svg>
              ) : (
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              )}
              {isTriggered ? 'Deactivate' : 'Activate'}
            </button>
          )}
        </div>
      </div>

      {auditOpen && <RiskAuditModal risk={risk} onClose={() => setAuditOpen(false)} />}
    </>
  );
};

const MyRisksList = ({ statusFilter, refreshKey, targetRiskId, initialOwnedFilter, initialCreatedFilter }: { statusFilter: string; refreshKey?: number; targetRiskId?: string | null; initialOwnedFilter?: boolean; initialCreatedFilter?: boolean }) => {
  const [risks, setRisks] = useState<Risk[]>([]);
  const [loadingState, setLoadingState] = useState({
    isLoading: true,
    hasError: false,
    errorMessage: '',
    retryCount: 0,
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedRisk, setSelectedRisk] = useState<Risk | null>(null);
  const [selectedRiskForEdit, setSelectedRiskForEdit] = useState<Risk | null>(null);
  // Edit is only ever reachable for an Org User on a Draft/Rejected risk
  // (canEdit gates the button to exactly that) and always for a
  // Facilitator -- both go through NewRiskModal, which for an Org User
  // additionally hides Mitigation Measures (Facilitator-only at every
  // stage, same as Risk Review's own edit flow).
  const [newRiskEditOpen, setNewRiskEditOpen] = useState(false);
  // Ownership dropdown (Organization User only) -- applies on top of
  // whichever status tab is active, rather than being its own tab.
  const [ownershipFilter, setOwnershipFilter] = useState<'all' | 'owned' | 'created'>(
    initialOwnedFilter ? 'owned' : initialCreatedFilter ? 'created' : 'all'
  );
  const { user } = useAuth();
  const isOrgUser = user?.role === 'Organization User';
  const { effectiveConsortiumIds, isFilterActive, consortiaLoading } = useConsortium();

  useEffect(() => {
    if (initialOwnedFilter) setOwnershipFilter('owned');
    else if (initialCreatedFilter) setOwnershipFilter('created');
  }, [initialOwnedFilter, initialCreatedFilter]);

  const isOwnedByUser = useCallback((risk: Risk) => {
    if (!user?.organizationId) return false;
    return (risk.ownerOrganizations || []).some((o) => getOrgId(o) === user.organizationId);
  }, [user?.organizationId]);

  // Whether this Organization User's own org actually submitted the risk --
  // distinct from orgRoles, which a Facilitator can assign to OTHER
  // organizations (e.g. for a cross-org mitigation task) and which is why
  // risks from unrelated orgs/consortia can otherwise show up here. Also
  // falls back to "did I personally create this" -- NewRiskModal used to
  // submit an empty organization[] on every risk it created (a stale TODO),
  // so risks created before that was fixed have no organization match at
  // all and would otherwise never pass this filter.
  const isMyOrgRisk = useCallback((risk: Risk) => {
    if (user?.id && getOrgId(risk.createdBy as unknown as { _id?: string; id?: string }) === user.id) return true;
    if (!user?.organizationId) return false;
    return (risk.organization || []).some((o) => getOrgId(o) === user.organizationId);
  }, [user?.id, user?.organizationId]);

  const filterRisks = useCallback((risks: Risk[]) => {
    // Apply status filter
    let filtered = risks;
    if (statusFilter === 'Draft') filtered = filtered.filter(r => r.status === 'Draft');
    else if (statusFilter === 'Under Review') filtered = filtered.filter(r => r.status === 'Pending');
    else if (statusFilter === 'Rejected') filtered = filtered.filter(r => r.status === 'Rejected');
    else if (statusFilter === 'Shared') filtered = filtered.filter(r => r.status === 'Approved');

    // Visibility is org/consortium-wide at every status -- Draft, Pending
    // and Rejected included. Any colleague in the same organization with
    // access to the risk's consortium can see and pick up a teammate's
    // risk (isMyOrgRisk below already requires that org+consortium match),
    // not just whoever happened to create it.

    // All Risks deliberately includes every risk this org has ANY role on
    // (via orgRoles/ownerOrganizations) -- a cross-org mitigation
    // assignment is meant to be visible there. The other four status tabs
    // are "my organization's own submissions", so they're narrowed to
    // risks this org actually created, not ones it was merely later
    // assigned a mitigation role on.
    if (isOrgUser && statusFilter !== 'All Risks') {
      filtered = filtered.filter(isMyOrgRisk);
    }

    // Ownership dropdown only exists on All Risks/Shared -- don't let a
    // value picked there silently keep filtering other tabs that have no
    // visible control to explain why.
    const showOwnershipFilter = statusFilter === 'All Risks' || statusFilter === 'Shared';
    if (showOwnershipFilter && ownershipFilter === 'owned') filtered = filtered.filter(isOwnedByUser);
    if (showOwnershipFilter && ownershipFilter === 'created') filtered = filtered.filter(isMyOrgRisk);

    // Apply the header's global consortium filter, same as every other page.
    if (!consortiaLoading) {
      filtered = filtered.filter((risk) => {
        const riskConsortiumIds = Array.isArray(risk.consortium) ? risk.consortium.map(c => c._id) : [];
        if (isFilterActive && riskConsortiumIds.length === 0) return false;
        if (riskConsortiumIds.length > 0 && !riskConsortiumIds.some(id => effectiveConsortiumIds.includes(id))) return false;
        return true;
      });
    }

    return filtered;
  }, [statusFilter, ownershipFilter, isOwnedByUser, isOrgUser, isMyOrgRisk, effectiveConsortiumIds, isFilterActive, consortiaLoading]);

  const refreshRisks = useCallback(async () => {
    setLoadingState({
      isLoading: true,
      hasError: false,
      errorMessage: '',
      retryCount: loadingState.retryCount,
    });

    try {
      const isOrgUser = user?.role === 'Organization User';
      const orgId = user?.organizationId;
      const res = isOrgUser && orgId
        ? await risksService.getRisksByOrgRole(orgId)
        : user?.role === 'Facilitator'
        ? await risksService.getMyRisks()
        : await risksService.getRisks();

      if (res.success && res.data) {
        const risksData = Array.isArray(res.data.data) ? res.data.data : Array.isArray(res.data) ? res.data : [];
        setRisks(risksData);
        setLoadingState({
          isLoading: false,
          hasError: false,
          errorMessage: '',
          retryCount: 0,
        });
      } else {
        throw new Error(res.error || 'Failed to fetch risks');
      }
    } catch (error) {
      console.error('Error fetching risks:', error);
      const errorMessage = error instanceof Error ? error.message : 'Failed to load risks';
      setLoadingState({
        isLoading: false,
        hasError: true,
        errorMessage,
        retryCount: loadingState.retryCount + 1,
      });
      showToast.error(errorMessage);
      // Set empty array on error to show "no risks" instead of leaving stale data
      setRisks([]);
    }
  }, [loadingState.retryCount]);

  useEffect(() => {
    refreshRisks();
  }, [refreshKey]);

  const filteredRisks = filterRisks(risks);

  const handleEditRisk = (risk: Risk) => {
    setSelectedRiskForEdit(risk);
    setNewRiskEditOpen(true);
  };

  const handleToggleTrigger = async (riskId: string, isCurrentlyTriggered: boolean) => {
    const newStatus = isCurrentlyTriggered ? 'Not Triggered' : 'Triggered';
    try {
      const response = await risksService.updateRisk(riskId, { triggerStatus: newStatus } as unknown as Partial<Risk>);
      if (!response.success) {
        showToast.error(response.error || 'Failed to update trigger status');
        return;
      }
      showToast.success(`Risk ${newStatus.toLowerCase()} successfully`);
      refreshRisks();
    } catch (error) {
      console.error('Error toggling trigger status:', error);
      showToast.error('Failed to update trigger status');
    }
  };

  const handleRetry = () => {
    refreshRisks();
  };

  if (loadingState.isLoading) {
    return (
      <div className="py-8">
        <RotatingMessageLoader
          title="Loading Your Risks"
          messages={[
            'Preparing your risk insights…',
            'Analyzing your submissions…',
            'Organizing risk data…',
            'Building your risk portfolio…',
            'Gathering consortium information…'
          ]}
        />
      </div>
    );
  }

  if (loadingState.hasError) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-8 text-center">
        <div className="mb-4">
          <svg className="w-16 h-16 text-red-500 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Failed to Load Risks</h3>
          <p className="text-gray-600 mb-4">{loadingState.errorMessage}</p>
          <button
            onClick={handleRetry}
            className="bg-[#FBBF77] hover:bg-[#f9b15c] text-[#0b1320] rounded px-6 py-2 text-sm font-medium transition"
          >
            Retry Loading
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      {isOrgUser && (statusFilter === 'All Risks' || statusFilter === 'Shared') && (
        <div className="mb-4 max-w-xs">
          <Dropdown
            label="Ownership"
            options={[
              { value: 'all', label: 'All Risks' },
              { value: 'owned', label: 'Owned by My Organization' },
              { value: 'created', label: 'Created by My Organization' },
            ]}
            value={ownershipFilter}
            onChange={(v) => setOwnershipFilter(v as 'all' | 'owned' | 'created')}
            fullWidth
          />
        </div>
      )}
      {filteredRisks.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-xl min-h-[100px] flex items-center justify-center text-gray-500 text-lg">
          {risks.length === 0 ? 'No risks created yet.' : 'No risks found in this category.'}
        </div>
      ) : (
        filteredRisks.map((risk) => (
          <RiskCard
            key={risk._id}
            risk={risk}
            onViewDetails={() => {
              setSelectedRisk(risk);
              setDrawerOpen(true);
            }}
            onEdit={() => handleEditRisk(risk)}
            userRole={user?.role}
            isOwned={isOwnedByUser(risk)}
            canViewAudit={!isOrgUser || isMyOrgRisk(risk) || risk.status === 'Approved'}
            isTarget={!!targetRiskId && targetRiskId === risk._id}
            onToggleTrigger={handleToggleTrigger}
          />
        ))
      )}
      <RiskDetailsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        risk={selectedRisk}
        onUpdated={refreshRisks}
      />

      {/* NewRiskModal — handles editing for both Org Users (Draft/Rejected
          only, per canEdit) and Facilitators */}
      <NewRiskModal
        isOpen={newRiskEditOpen}
        onClose={() => { setNewRiskEditOpen(false); setSelectedRiskForEdit(null); }}
        editMode={true}
        riskId={selectedRiskForEdit?._id || ''}
        onUpdated={refreshRisks}
      />
    </div>
  );
};

export default MyRisksList; 