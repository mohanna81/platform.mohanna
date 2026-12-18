'use client';

import React, { useEffect, useState } from 'react';
import { mitigationTrackingService, MitigationTracking, TrackingStatus } from '@/lib/api/services/mitigationTracking';

// Read-only mitigation status for a risk: each organization's measures with
// their current stage. Same rules as the Edit Risk tracker
// (risk-review/MitigationTracker): an organization's measures are its
// orgRoles[].measures (or its legacy role text), and a measure with no
// tracking record yet counts as Not Started. Offers no controls.

/* eslint-disable @typescript-eslint/no-explicit-any */
const measuresOf = (orgRole: any): string[] => {
  const ms = (Array.isArray(orgRole?.measures) ? orgRole.measures : []).filter((m: unknown) => typeof m === 'string' && m.trim());
  if (ms.length > 0) return ms;
  return typeof orgRole?.role === 'string' && orgRole.role.trim() ? [orgRole.role] : [];
};

const orgIdOf = (org: any): string => (org && typeof org === 'object' ? org._id || org.id || '' : typeof org === 'string' ? org : '');

const BADGE: Record<TrackingStatus, string> = {
  'Applied': 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'In Progress': 'bg-amber-50 text-amber-700 border-amber-200',
  'Not Started': 'bg-gray-100 text-gray-600 border-gray-200',
};

const MitigationStatusView = ({ riskId, orgRoles }: { riskId: string; orgRoles: any[] | undefined }) => {
  const [tracking, setTracking] = useState<MitigationTracking[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    mitigationTrackingService.getTrackingByRisk(riskId)
      .then((res) => {
        if (cancelled) return;
        if (res.data?.success && Array.isArray(res.data.data)) setTracking(res.data.data);
        else setFailed(true);
      })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [riskId]);

  const orgs = (Array.isArray(orgRoles) ? orgRoles : [])
    .map((r) => ({ id: orgIdOf(r?.organization), name: r?.organization?.name || '', measures: measuresOf(r) }))
    .filter((o) => o.id && o.measures.length > 0);

  const statusOf = (orgId: string, index: number): TrackingStatus => {
    const entry = tracking
      .filter((t) => t.measureIndex === index && t.measureType === 'Mitigation' && orgIdOf(t.organization) === orgId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())[0];
    return entry?.status ?? 'Not Started';
  };

  if (orgs.length === 0) return <p className="text-gray-500 text-sm">No mitigation measures assigned to organizations yet.</p>;
  if (loading) return <p className="text-gray-500 text-sm">Loading mitigation status...</p>;
  // Don't show every measure as "Not Started" when the statuses couldn't be read.
  if (failed) return <p className="text-gray-500 text-sm">Mitigation status could not be loaded.</p>;

  const all = orgs.flatMap((o) => o.measures.map((_, i) => statusOf(o.id, i)));
  const count = (s: TrackingStatus) => all.filter((x) => x === s).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-gray-600">{count('Applied')}/{all.length} applied</span>
        {(['Applied', 'In Progress', 'Not Started'] as TrackingStatus[]).map((s) => count(s) > 0 && (
          <span key={s} className={`px-2 py-0.5 rounded-full border font-medium ${BADGE[s]}`}>{count(s)} {s}</span>
        ))}
      </div>
      {orgs.map((o) => (
        <div key={o.id} className="rounded-lg border border-gray-200 overflow-hidden">
          <div className="px-3 py-2 bg-gray-50 border-b border-gray-100 text-sm font-semibold text-gray-800">{o.name || 'Organization'}</div>
          <ul className="divide-y divide-gray-100">
            {o.measures.map((m, i) => {
              const s = statusOf(o.id, i);
              return (
                <li key={i} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                  <span className="flex items-start gap-2 min-w-0">
                    <span className="inline-flex items-center justify-center w-5 h-5 bg-[#2a9d8f] text-white rounded-full text-[10px] font-bold flex-shrink-0 mt-0.5">{i + 1}</span>
                    <span className="text-gray-800 whitespace-pre-wrap break-words">{m}</span>
                  </span>
                  <span className={`flex-shrink-0 px-2 py-0.5 rounded-full border text-xs font-medium ${BADGE[s]}`}>{s}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
};
/* eslint-enable @typescript-eslint/no-explicit-any */

export default MitigationStatusView;
