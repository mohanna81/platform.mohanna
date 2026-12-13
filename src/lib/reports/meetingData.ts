import { meetingsService, Meeting } from '@/lib/api/services/meetings';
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

/** Every meeting visible to this Facilitator, scoped the same way
 *  meetings/page.tsx's scopedMeetings already is: narrowed to the active
 *  role's own consortia, then further narrowed by the header's global
 *  consortium filter. */
export async function fetchFacilitatorMeetings(user: AuthUser, effectiveConsortiumIds: string[]): Promise<Meeting[]> {
  const response = await meetingsService.getMeetings();
  if (!response.success || !response.data?.data) return [];

  const myConsortiumIds = new Set((user.consortia || []).map(String));

  return response.data.data.filter((meeting) => {
    const consortiumIds = (Array.isArray(meeting.consortium) ? meeting.consortium : [meeting.consortium])
      .map((c) => getEntityId(c))
      .filter(Boolean);
    if (myConsortiumIds.size > 0 && !consortiumIds.some((id) => myConsortiumIds.has(id))) return false;
    if (consortiumIds.length > 0 && !consortiumIds.some((id) => effectiveConsortiumIds.includes(id))) return false;
    return true;
  });
}

export function meetingConsortiumNames(meeting: Meeting): string {
  return Array.isArray(meeting.consortium) ? meeting.consortium.map((c) => c.name).filter(Boolean).join(', ') : '';
}

export function meetingOrganizationNames(meeting: Meeting): string {
  return Array.isArray(meeting.organization) ? meeting.organization.map((o) => o.name).filter(Boolean).join(', ') : '';
}

export function meetingAttendeeNames(meeting: Meeting): string {
  return Array.isArray(meeting.attendees) ? meeting.attendees.map((a) => a.name).filter(Boolean).join(', ') : '';
}
