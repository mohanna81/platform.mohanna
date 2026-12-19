'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth/AuthContext';
import { organizationsService } from '@/lib/api/services/organizations';
import { fetchConsortiaByRole, consortiaService } from '@/lib/api/services/consortia';
import { getConsortiumLifecycle } from '@/lib/utils/consortiumLifecycle';
import { showToast } from '@/lib/utils/toast';

interface ConsortiumInfo {
  id: string;
  name: string;
  status?: string;
  closedAt?: string | null;
}

/**
 * Shows which organization and consortium(s) the logged-in user belongs to.
 * A multi-role user can hold several (role, consortia[]) combinations at
 * once -- rather than only showing whichever is currently active, this
 * lists every one of them, with the active one visually distinguished, so
 * it's clear at a glance what the "Switch Role" control actually switches
 * between.
 *
 * Any consortium in its 30-day post-close grace period (or past it) also
 * gets a small closure notice alongside the normal pills, with a countdown
 * and, once expired, a Request Reopen action -- only an Admin can reopen it then.
 */
export default function UserScopeBadges() {
  const { user } = useAuth();
  const [orgName, setOrgName] = useState<string | null>(null);
  const [consortiumNames, setConsortiumNames] = useState<ConsortiumInfo[]>([]);
  const [requestedReopen, setRequestedReopen] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!user) {
      setOrgName(null);
      return;
    }
    if (user.organizationId) {
      organizationsService.getOrganizationById(user.organizationId)
        .then(res => {
          const org = res.data?.data;
          setOrgName(org?.name || null);
        })
        .catch(() => setOrgName(null));
    } else {
      setOrgName(null);
    }
  }, [user?.organizationId]);

  useEffect(() => {
    if (!user) {
      setConsortiumNames([]);
      return;
    }
    fetchConsortiaByRole(user)
      .then(list => setConsortiumNames(list.map(c => ({
        id: c.id || c._id,
        name: c.name,
        status: c.status,
        closedAt: c.closedAt,
      }))))
      .catch(() => setConsortiumNames([]));
  }, [user?.id, user?.role]);

  const handleRequestReopen = async (consortiumId: string, consortiumName: string) => {
    try {
      await consortiaService.requestReopen(consortiumId);
      setRequestedReopen(prev => new Set(prev).add(consortiumId));
      showToast.success(`Reopen request sent to Admins for "${consortiumName}".`);
    } catch {
      showToast.error('Failed to send reopen request.');
    }
  };

  if (!user) return null;

  const roleAssignments = user.roleAssignments || [];
  const hasMultipleRoles = roleAssignments.length > 1;

  if (!orgName && consortiumNames.length === 0 && !hasMultipleRoles) return null;

  // Every consortium currently in scope, from whichever source applies, deduped
  // by id -- this is what the closure notices below are derived from.
  const allConsortia: ConsortiumInfo[] = hasMultipleRoles
    ? Array.from(new Map(roleAssignments.flatMap(a => a.consortia).map(c => [c.id, c])).values())
    : consortiumNames;
  const closedConsortia = allConsortia.filter(c => getConsortiumLifecycle(c).isClosed);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mt-3">
        {orgName && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-100 px-3 py-1 rounded-full">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4" />
            </svg>
            {orgName}
          </span>
        )}

        {hasMultipleRoles ? (
          roleAssignments.map(a => (
            <span
              key={a.id}
              title={a.isActive ? 'Currently active role' : 'Switch to this role to act as it'}
              className={`inline-flex items-center gap-1.5 text-xs font-medium border px-3 py-1 rounded-full ${
                a.isActive
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-gray-50 text-gray-500 border-gray-200'
              }`}
            >
              {a.isActive && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block flex-shrink-0" />}
              <span className="font-semibold">{a.role}</span>
              {a.consortia.length > 0 && <span>· {a.consortia.map(c => c.name).join(', ')}</span>}
            </span>
          ))
        ) : (
          consortiumNames.map(c => (
            <span
              key={c.id}
              className="inline-flex items-center gap-1.5 text-xs font-medium bg-teal-50 text-teal-700 border border-teal-100 px-3 py-1 rounded-full"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
              {c.name}
            </span>
          ))
        )}

        {closedConsortia.map(c => {
          const lifecycle = getConsortiumLifecycle(c);
          const alreadyRequested = requestedReopen.has(c.id);

          if (!lifecycle.isExpired) {
            return (
              <span
                key={c.id}
                title={`This consortium closed and will become read-only in ${lifecycle.daysRemaining} day(s).`}
                className="inline-flex items-center gap-1 text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block flex-shrink-0" />
                {c.name} · Closes in {lifecycle.daysRemaining}d
              </span>
            );
          }

          return (
            <span
              key={c.id}
              className="inline-flex items-center gap-1 text-[11px] font-medium bg-gray-100 text-gray-500 border border-gray-200 px-2 py-0.5 rounded-full"
            >
              {c.name} · Closed
              {/* Reopen requests go through Facilitators only. */}
              {user.role === 'Admin' || user.role === 'Super_user' ? null : user.role !== 'Facilitator' ? (
                <span className="text-gray-400" title="Ask your consortium's Facilitator to request a reopen.">· Contact your Facilitator to reopen</span>
              ) : alreadyRequested ? (
                <span className="text-gray-400">· Requested</span>
              ) : (
                <button
                  type="button"
                  onClick={() => handleRequestReopen(c.id, c.name)}
                  className="underline decoration-dotted hover:text-gray-900"
                >
                  Request reopen
                </button>
              )}
            </span>
          );
        })}
      </div>
    </>
  );
}
