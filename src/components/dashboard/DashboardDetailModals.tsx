'use client';
import React from 'react';
import Modal from '@/components/common/Modal';
import { formatDateTimeRangeWithTimezone } from '@/lib/utils/timezone';
import MitigationStatusView from '@/components/common/MitigationStatusView';

// View-only detail modals opened from the dashboard's lists. They render the
// record exactly as the list API returned it and offer no actions, so
// opening one never changes anything.

type Named = { _id?: string; id?: string; name?: string } | string | null | undefined;

const nameOf = (v: Named): string => (v && typeof v === 'object' ? v.name || '' : '');
const namesOf = (list: unknown): string =>
  Array.isArray(list) ? list.map((v) => nameOf(v as Named)).filter(Boolean).join(', ') : '';

const Field = ({ label, children, wide = false }: { label: string; children: React.ReactNode; wide?: boolean }) => (
  <div className={wide ? 'md:col-span-2' : ''}>
    <div className="font-semibold text-gray-900 mb-1 text-sm">{label}</div>
    <div className="text-gray-800 bg-gray-50 p-3 rounded-lg whitespace-pre-wrap break-words text-sm">{children || 'Not specified'}</div>
  </div>
);

const LIKELIHOOD: Record<string, string> = { '1': 'Rare', '2': 'Unlikely', '3': 'Possible', '4': 'Likely', '5': 'Almost Certain' };
const SEVERITY: Record<string, string> = { '1': 'Insignificant', '2': 'Minor', '3': 'Moderate', '4': 'Major', '5': 'Critical' };

const scoreLabel = (value: string | undefined, labels: Record<string, string>) =>
  value ? `${labels[value] || 'Not specified'} (${value})` : '';

/* eslint-disable @typescript-eslint/no-explicit-any */
export const RiskViewModal = ({ risk, onClose }: { risk: any | null; onClose: () => void }) => {
  if (!risk) return null;
  const likelihood = parseInt(risk.likelihood) || 0;
  const severity = parseInt(risk.severity) || 0;
  const ranking = likelihood && severity ? String(likelihood * severity) : '';

  return (
    <Modal isOpen onClose={onClose} title="Risk Details" size="xl" showCloseButton>
      <div className="space-y-4 text-black">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Risk Title">{risk.title}</Field>
          <Field label="Risk Code">{risk.code}</Field>
          <Field label="Risk Statement" wide>{risk.statement}</Field>
          <Field label="Category">{risk.category}</Field>
          <Field label="Status">{risk.status}</Field>
          <Field label="Likelihood">{scoreLabel(risk.likelihood, LIKELIHOOD)}</Field>
          <Field label="Severity">{scoreLabel(risk.severity, SEVERITY)}</Field>
          <Field label="Risk Ranking">{ranking}</Field>
          <Field label="Trigger Status">{risk.triggerStatus || 'Not Triggered'}</Field>
          <Field label="Trigger Indicator" wide>{risk.triggerIndicator}</Field>
          <Field label="Mitigation Measures" wide>{risk.mitigationMeasures}</Field>
          <Field label="Preventive Measures" wide>{risk.preventiveMeasures}</Field>
          <Field label="Reactive Measures" wide>{risk.reactiveMeasures}</Field>
          <Field label="Consortium" wide>{namesOf(risk.consortium)}</Field>
          {/* Same read-only view as the Shared Risks details: each
              organization's measures with their current status. */}
          <div className="md:col-span-2">
            <div className="font-semibold text-gray-900 mb-1 text-sm">Organization Roles &amp; Mitigation Status</div>
            <div className="bg-gray-50 p-3 rounded-lg">
              <MitigationStatusView riskId={risk._id} orgRoles={risk.orgRoles} />
            </div>
          </div>
          <Field label="Created At">{risk.createdAt ? new Date(risk.createdAt).toLocaleString() : ''}</Field>
          <Field label="Last Updated">{risk.updatedAt ? new Date(risk.updatedAt).toLocaleString() : ''}</Field>
        </div>
      </div>
    </Modal>
  );
};

const agendaPoints = (agenda: string | undefined): string[] => {
  if (!agenda || !agenda.trim()) return [];
  const points = agenda.split(/\s*[•]\s*|\n/).map((s) => s.trim()).filter(Boolean);
  return points.length > 0 ? points : [agenda];
};

export const MeetingViewModal = ({ meeting, onClose }: { meeting: any | null; onClose: () => void }) => {
  if (!meeting) return null;
  const points = agendaPoints(meeting.agenda);
  const attendees: any[] = Array.isArray(meeting.attendees) ? meeting.attendees.filter((a: any) => a && typeof a === 'object') : [];
  const links: Array<{ title?: string; url?: string }> = Array.isArray(meeting.links) ? meeting.links.filter((l: any) => l?.url) : [];

  return (
    <Modal isOpen onClose={onClose} title="Meeting Details" size="xl" showCloseButton>
      <div className="space-y-4 text-black">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Title" wide>{meeting.title}</Field>
          <Field label="Date & Time" wide>
            {meeting.date ? formatDateTimeRangeWithTimezone(meeting.date, meeting.startTime, meeting.endTime, meeting.timezone) : ''}
          </Field>
          <Field label="Type">{meeting.meetingType}</Field>
          <Field label="Status">{meeting.status}</Field>
          <Field label="Location">{meeting.location}</Field>
          <Field label="Meeting Link">
            {meeting.meetingLink ? (
              <a href={meeting.meetingLink} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline break-all">
                {meeting.meetingLink}
              </a>
            ) : ''}
          </Field>
          <Field label="Consortium">{namesOf(meeting.consortium)}</Field>
          <Field label="Organizations">{namesOf(meeting.organization)}</Field>
          <Field label="Agenda" wide>
            {points.length > 1 ? (
              <ul className="list-disc ml-4 space-y-1">
                {points.map((p, i) => <li key={i}>{p}</li>)}
              </ul>
            ) : points[0] || ''}
          </Field>
          {links.length > 0 && (
            <Field label="Additional Links" wide>
              <ul className="space-y-1">
                {links.map((l, i) => (
                  <li key={i}>
                    <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline break-all">
                      {l.title || l.url}
                    </a>
                  </li>
                ))}
              </ul>
            </Field>
          )}
          <Field label={`Attendees (${attendees.length})`} wide>
            {attendees.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {attendees.map((a, i) => (
                  <span key={a._id || a.id || i} className="inline-block bg-white text-gray-900 rounded-full px-3 py-1 text-xs font-medium border border-gray-200">
                    {a.name}{a.role ? ` (${a.role})` : ''}
                  </span>
                ))}
              </div>
            ) : ''}
          </Field>
        </div>
      </div>
    </Modal>
  );
};
// Same rules as the Action Items page (app/action-items/page.tsx), so the
// modal never disagrees with the card for the same item.
const assigneeNames = (item: any): string[] => {
  const n = (v: any) => (v && typeof v === 'object' ? v.name || '' : '');
  if (Array.isArray(item.organizationUser) && item.organizationUser.length > 0) {
    return item.organizationUser.map(n).filter(Boolean);
  }
  const names: string[] = [];
  if (n(item.assignTo)) names.push(n(item.assignTo));
  (Array.isArray(item.additionalAssignees) ? item.additionalAssignees : []).forEach((a: any) => {
    const name = n(a);
    if (name && !names.includes(name)) names.push(name);
  });
  return names;
};

const localDay = (dateStr?: string) => {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const displayStatus = (item: any): { status: string; days: number | null } => {
  if (!item.implementationDate) return { status: item.status, days: null };
  const days = Math.ceil((new Date(item.implementationDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  if (item.status === 'Complete') return { status: item.status, days };
  if (days < 0 || (days <= 2 && item.status === 'In Progress')) return { status: 'At Risk', days };
  return { status: item.status, days };
};

export const ActionItemViewModal = ({ item, onClose }: { item: any | null; onClose: () => void }) => {
  if (!item) return null;
  const { status, days } = displayStatus(item);
  const relatedRisks: string[] = Array.isArray(item.relatedRisks) && item.relatedRisks.length > 0
    ? item.relatedRisks.map((r: any) => r?.title).filter(Boolean)
    : item.relatedRisk && typeof item.relatedRisk === 'object'
      ? [item.relatedRisk.title || item.relatedRisk.name].filter(Boolean)
      : [];
  const consortium = Array.isArray(item.consortium) ? namesOf(item.consortium) : nameOf(item.consortium);
  const dueNote = days === null || status === 'Complete' ? ''
    : days < 0 ? ` (${-days} day${days === -1 ? '' : 's'} overdue)`
    : days === 0 ? ' (due today)'
    : ` (${days} day${days === 1 ? '' : 's'} left)`;

  return (
    <Modal isOpen onClose={onClose} title="Action Item Details" size="xl" showCloseButton>
      <div className="space-y-4 text-black">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Title" wide>{item.title}</Field>
          <Field label="Description" wide>{item.description}</Field>
          <Field label="Status">{status}</Field>
          <Field label="Due Date">{item.implementationDate ? `${localDay(item.implementationDate)}${dueNote}` : ''}</Field>
          <Field label="Assigned To" wide>{assigneeNames(item).join(', ') || 'Unassigned'}</Field>
          <Field label="Organizations">{namesOf(item.organization)}</Field>
          <Field label="Consortium">{consortium}</Field>
          <Field label="Related Risks" wide>
            {relatedRisks.length > 0 ? (
              <ul className="list-disc ml-4 space-y-1">{relatedRisks.map((t, i) => <li key={i}>{t}</li>)}</ul>
            ) : ''}
          </Field>
          <Field label="Created By">{nameOf(item.createdBy)}</Field>
          {/* UTC calendar day, as on the Action Items cards. */}
          <Field label="Created">{item.createdAt ? String(item.createdAt).slice(0, 10) : ''}</Field>
        </div>
      </div>
    </Modal>
  );
};
/* eslint-enable @typescript-eslint/no-explicit-any */
