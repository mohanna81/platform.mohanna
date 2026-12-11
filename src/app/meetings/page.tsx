"use client";
import React, { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import MeetingsTabs from "@/components/meetings/MeetingsTabs";
import MeetingCard from "@/components/meetings/MeetingCard";
import PastMeetingCard from "@/components/meetings/PastMeetingCard";
import CalendarViewCard from "@/components/meetings/CalendarViewCard";
import Layout from '@/components/common/Layout';
import NewMeetingModal from "@/components/meetings/NewMeetingModal";
import Button from "@/components/common/Button";
import Loader from '@/components/common/Loader';
import { meetingsService } from "@/lib/api/services/meetings";
import { showToast } from "@/lib/utils/toast";
import { useAuth } from "@/lib/auth/AuthContext";
import type { CreateMeetingRequest, Meeting } from "@/lib/api/services/meetings";
import CompleteMeetingModal from '@/components/meetings/CompleteMeetingModal';
import { getUserTimezone } from "@/lib/utils/timezone";
import { fetchConsortiaByRole, Consortium } from '@/lib/api/services/consortia';
import { fetchOrganizationsByRole, Organization } from '@/lib/api/services/organizations';
import { normalizeRole } from '@/lib/utils/roleHierarchy';
import { actionItemsService } from '@/lib/api/services/actionitems';
import { useConsortium } from '@/lib/context/ConsortiumContext';

function MeetingsContent() {
  const { user } = useAuth();
  const { effectiveConsortiumIds } = useConsortium();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState("Upcoming");
  const [modalOpen, setModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [consortia, setConsortia] = useState<{ id: string; name: string }[]>([]);
  // Full consortium records (with each one's member organizations), kept
  // separate from the flattened `consortia` dropdown options above -- the
  // modal needs this to narrow the Organizations dropdown down to the
  // selected consortium's own members.
  const [rawConsortia, setRawConsortia] = useState<Consortium[]>([]);
  const [organizations, setOrganizations] = useState<{ id: string; name: string }[]>([]);
  // Edit modal state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingMeeting, setEditingMeeting] = useState<Meeting | null>(null);
  // Complete modal state
  const [completeModalOpen, setCompleteModalOpen] = useState(false);
  const [completingMeeting, setCompletingMeeting] = useState<Meeting | null>(null);
  // Deep-link target from a notification (e.g. "Meeting Minutes Available")
  const [targetMeetingId, setTargetMeetingId] = useState<string | null>(null);
  const [autoOpenMinutes, setAutoOpenMinutes] = useState(false);

  // getAttendeeMeetings(user.id) returns every meeting this person was
  // ever invited to, with no way to tell which role an invite belongs to --
  // a multi-role user otherwise sees meetings from both roles mixed/
  // overlapping together regardless of which role is currently active.
  // user.consortia always reflects whichever role is active right now, so
  // this narrows the list down to meetings whose consortium is among the
  // active role's (same fix already applied to the Calendar page). Accounts
  // with no consortia (e.g. Admin) are left unrestricted by this role check --
  // on top of that, every account is also narrowed by the header's global
  // consortium filter (effectiveConsortiumIds), which for Admin defaults to
  // every consortium in the system until they narrow it themselves.
  const scopedMeetings = useMemo(() => {
    const myConsortiumIds = new Set((user?.consortia || []).map(String));
    return meetings.filter((m) => {
      const consortiumIds = (Array.isArray(m.consortium) ? m.consortium : [m.consortium])
        .map((c) => (c && typeof c === 'object' ? (c as { _id?: string; id?: string })._id || (c as { id?: string }).id : c))
        .filter(Boolean)
        .map(String);
      if (myConsortiumIds.size > 0 && !consortiumIds.some((id) => myConsortiumIds.has(id))) return false;
      if (consortiumIds.length > 0 && !consortiumIds.some((id) => effectiveConsortiumIds.includes(id))) return false;
      return true;
    });
  }, [meetings, user?.consortia, effectiveConsortiumIds]);

  // Reactive to the URL's search params (unlike reading
  // window.location.search in a mount-only effect), so a notification
  // clicked from the global header bell while already on this page -- a
  // same-route router.push with no remount -- still re-applies the
  // deep-link target instead of being silently ignored.
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'upcoming') setActiveTab('Upcoming');
    else if (tab === 'past') setActiveTab('Past Meetings');
    const meetingId = searchParams.get('meetingId');
    if (meetingId) setTargetMeetingId(meetingId);
    if (searchParams.get('view') === 'minutes') setAutoOpenMinutes(true);
  }, [searchParams]);

  // Scroll to and highlight the meeting a notification deep-linked to.
  const scrollToTargetRef = (meetingId: string) => (el: HTMLDivElement | null) => {
    if (el && meetingId === targetMeetingId) {
      setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 100);
    }
  };
  const targetHighlightClass = (meetingId: string) =>
    meetingId === targetMeetingId ? 'ring-2 ring-[#2a9d8f] ring-offset-2 rounded-xl' : '';

  // Check if user can schedule meetings (not Organization User role)
  const canScheduleMeetings = user?.role !== 'Organization User';

  // Check if user can edit a specific meeting
  const canEditMeeting = (meeting: Meeting) => {
    if (!user?.id) return false;
    
    const userRole = normalizeRole(user.role);
    
    // Organization Users can only edit meetings they created
    if (userRole === 'Organization User') {
      const isCreator = 
        (typeof meeting.createdBy === 'string' && meeting.createdBy === user.id) ||
        (typeof meeting.createdBy === 'object' && (meeting.createdBy.id === user.id || meeting.createdBy._id === user.id));
      return isCreator;
    }
    
    // Higher roles (Admin, Facilitator, Super_user) can edit any meeting
    return true;
  };

  // Check if user can delete a specific meeting
  const canDeleteMeeting = (meeting: Meeting) => {
    if (!user?.id) return false;
    
    // Only the creator can delete meetings
    const isCreator = 
      (typeof meeting.createdBy === 'string' && meeting.createdBy === user.id) ||
      (typeof meeting.createdBy === 'object' && (meeting.createdBy.id === user.id || meeting.createdBy._id === user.id));
    
    return isCreator;
  };

  // Admins and Facilitators can delete past meetings
  const canDeletePastMeeting = () => {
    if (!user?.role) return false;
    const role = normalizeRole(user.role);
    return role === 'Admin' || role === 'Facilitator' || role === 'Super_user';
  };

  const fetchMeetings = useCallback(async () => {
    try {
      setLoading(true);
      // Use attendee-specific endpoint to get only user's meetings
      // This includes both meetings they're invited to AND meetings they created
      if (!user?.id) {
        console.error('User ID not available');
        showToast.error('User information not available');
        return;
      }
      
      const response = await meetingsService.getAttendeeMeetings(user.id);
      
      if (response.success && response.data) {
        // Handle both possible response structures
        const meetingsData = Array.isArray(response.data) ? response.data : response.data.data;
        setMeetings(meetingsData);
      } else {
        console.error('Failed to fetch meetings:', response.error);
        showToast.error('Failed to load meetings');
      }
    } catch (error) {
      console.error('Error fetching meetings:', error);
      showToast.error('An error occurred while loading meetings');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (user?.id) {
      fetchMeetings();
    }
    async function fetchConsortiaOptions() {
      if (!user) return;
      const consortia = await fetchConsortiaByRole(user);
      setRawConsortia(consortia);
      setConsortia(consortia.map((c) => ({ id: c.id || c._id, name: c.name })));
    }
    fetchConsortiaOptions();
    
    // Role-based organization fetching
    async function fetchOrganizations() {
      if (!user) return;
      
      try {
        const organizations = await fetchOrganizationsByRole(user);
        setOrganizations(organizations.map((o: Organization) => ({ id: o.id || o._id, name: o.name })));
      } catch (error) {
        console.error('Error fetching organizations:', error);
        showToast.error('Failed to load organizations');
      }
    }
    
    fetchOrganizations();
  }, [user, fetchMeetings]);

  const handleScheduleMeeting = async (meetingData: CreateMeetingRequest) => {
    // Basic validation
    if (!meetingData.title.trim()) {
      showToast.error('Meeting title is required');
      return;
    }
    if (!meetingData.date) {
      showToast.error('Meeting date is required');
      return;
    }
    if (!meetingData.startTime || !meetingData.endTime) {
      showToast.error('Start time and end time are required');
      return;
    }
    if (meetingData.meetingType === 'Virtual' && !meetingData.meetingLink?.trim()) {
      showToast.error('Meeting link is required for virtual meetings');
      return;
    }
    if (meetingData.meetingType === 'Physical' && !meetingData.location?.trim()) {
      showToast.error('Meeting location is required for physical meetings');
      return;
    }
    if (!meetingData.consortium) {
      showToast.error('Please select a consortium');
      return;
    }
    // Organization is now optional, so no validation needed
    if (!meetingData.attendees || meetingData.attendees.length === 0) {
      showToast.error('At least one attendee is required');
      return;
    }
    // Ensure current user is in attendees list
    if (!meetingData.attendees.includes(user?.id || '')) {
      showToast.error('You must be included as an attendee');
      return;
    }

    setIsSubmitting(true);
    try {
      // Add createdBy and timezone to the payload
      const payload = { ...meetingData, createdBy: user?.id, timezone: getUserTimezone() };
      const response = await meetingsService.createMeeting(payload);
      if (response.success) {
        // Meeting created successfully
    setModalOpen(false);
        showToast.success('Meeting scheduled successfully!');
        // Refresh the meetings list
        fetchMeetings();
      } else {
        console.error('Failed to create meeting:', response.error);
        showToast.error(response.error || 'Failed to create meeting');
      }
    } catch (error) {
      console.error('Error creating meeting:', error);
      showToast.error('An unexpected error occurred while creating the meeting');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Edit meeting handler
  const handleEditMeeting = (meeting: Meeting) => {
    if (!canEditMeeting(meeting)) {
      showToast.error('You do not have permission to edit this meeting');
      return;
    }
    setEditingMeeting(meeting);
    setEditModalOpen(true);
  };

  // Update meeting submit
  const handleUpdateMeeting = async (meetingData: CreateMeetingRequest) => {
    if (!editingMeeting) return;
    setIsSubmitting(true);
    try {
      const response = await meetingsService.updateMeeting(editingMeeting._id, meetingData);
      if (response.success) {
        showToast.success('Meeting updated successfully!');
        setEditModalOpen(false);
        setEditingMeeting(null);
        fetchMeetings();
      } else {
        showToast.error(response.error || 'Failed to update meeting');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Complete meeting handler
  const handleCompleteMeeting = (meeting: Meeting) => {
    setCompletingMeeting(meeting);
    setCompleteModalOpen(true);
    setEditModalOpen(false);
    setEditingMeeting(null);
  };

  // Define ActionItem type based on Meeting type
  type AssignedToType = string | string[] | { id?: string; _id?: string };
  type ActionItem = {
    title: string;
    description: string;
    assignedTo: AssignedToType;
    deadline: string;
  };

  // Complete meeting submit
  const handleCompleteMeetingSubmit = async ({ minutes, actionItems, links }: { minutes: string; actionItems: ActionItem[]; links?: Array<{ title: string; url: string }> }) => {
    if (!completingMeeting) return;
    setIsSubmitting(true);
    try {
      const resolveIds = (v: AssignedToType): string[] => {
        if (Array.isArray(v)) return v.filter(Boolean);
        if (typeof v === 'string') return v ? [v] : [];
        return v?.id ? [v.id] : v?._id ? [v._id] : [];
      };

      const updateData = {
        minutes,
        // title/deadline round-trip into the meeting's own action item list
        // so reopening "Edit Minutes" restores them instead of showing
        // blank/defaulted values — the full ActionItem records created
        // below are a separate, unlinked copy used by the Action Items page.
        actionItems: actionItems.map(ai => {
          const assigneeIds = resolveIds(ai.assignedTo);
          return {
            title: ai.title,
            description: ai.description,
            assignedTo: assigneeIds[0] || '',
            additionalAssignees: assigneeIds.slice(1),
            deadline: ai.deadline ? new Date(`${ai.deadline}T00:00:00`).toISOString() : undefined,
          };
        }),
        links: links || [],
        status: 'Completed' as const,
      };
      
      
      // Send actionItems as array of objects
      const response = await meetingsService.updateMeeting(completingMeeting._id, updateData);
      
      
      if (response.success) {
        const consortiumId: string =
          Array.isArray(completingMeeting.consortium) && completingMeeting.consortium.length > 0
            ? (typeof completingMeeting.consortium[0] === 'object'
                ? (completingMeeting.consortium[0] as any)._id || (completingMeeting.consortium[0] as any).id || ''
                : String(completingMeeting.consortium[0]))
            : '';

        const organizationId: string =
          Array.isArray(completingMeeting.organization) && completingMeeting.organization.length > 0
            ? (typeof completingMeeting.organization[0] === 'object'
                ? (completingMeeting.organization[0] as any)._id || (completingMeeting.organization[0] as any).id || ''
                : String(completingMeeting.organization[0]))
            : '';

        const createdById: string = user?.id || '';

        const creationResults = await Promise.allSettled(
          actionItems.map(ai => {
            const assigneeIds = resolveIds(ai.assignedTo);
            const primaryId = assigneeIds[0] || '';
            const additionalAssignees = assigneeIds.slice(1);
            return actionItemsService.createActionItem({
              title: ai.title,
              description: ai.description,
              assignTo: primaryId,
              assignToModel: 'User',
              additionalAssignees,
              consortium: consortiumId,
              organization: organizationId || undefined,
              // Prisma's DateTime column requires a full ISO-8601 datetime —
              // ai.deadline is a date-only string ("2026-08-23") from a
              // <input type="date">, which it rejects. Same normalization
              // used by the action-items edit flow.
              implementationDate: new Date(`${ai.deadline}T00:00:00`).toISOString(),
              // 'Draft' isn't a real status on the Action Items board (its
              // tabs are In Progress / At Risk / Complete, and the overdue
              // auto-escalation only looks at 'In Progress') — items created
              // here need to start actionable, same as the standalone
              // "Assign Action" flow in action-items/page.tsx.
              status: 'In Progress',
              createdBy: createdById,
            } as any);
          })
        );

        // apiClient never rejects — a failed HTTP request resolves to
        // { success: false, error }, so checking only r.status === 'rejected'
        // never caught a real failure and action items could silently fail
        // to save while the UI reported success.
        const failedResults = creationResults.filter(r => r.status === 'rejected' || !r.value?.success);
        const failed = failedResults.length;
        if (failed > 0) {
          console.error('[CompleteMeeting] action item creation failures:', failedResults.map(r =>
            r.status === 'rejected' ? r.reason : r.value?.error
          ));
          showToast.error(
            failed === actionItems.length
              ? 'Meeting completed, but action items could not be saved.'
              : `Meeting completed, but ${failed} action item(s) could not be saved.`
          );
        } else {
          showToast.success('Meeting completed and action items created!');
        }
        setCompleteModalOpen(false);
        setCompletingMeeting(null);
        
        // Immediately update the local state to reflect the change
        setMeetings(prevMeetings => 
          prevMeetings.map(meeting => 
            meeting._id === completingMeeting._id 
              ? { ...meeting, status: 'Completed' as const, minutes, actionItems: updateData.actionItems, links: updateData.links }
              : meeting
          )
        );
        
        // Also refresh from the server to ensure consistency
        setTimeout(async () => {
          await fetchMeetings();
        }, 500);
      } else {
        console.error('Failed to complete meeting:', response.error);
        showToast.error(response.error || 'Failed to complete meeting');
      }
    } catch (error) {
      console.error('Error completing meeting:', error);
      showToast.error('An error occurred while completing the meeting');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete meeting handler
  const handleDeleteMeeting = async (id: string) => {
    // Find the meeting to check permissions
    const meeting = scopedMeetings.find(m => m._id === id);
    if (!meeting) {
      showToast.error('Meeting not found');
      return;
    }
    
    if (!canDeleteMeeting(meeting)) {
      showToast.error('You do not have permission to delete this meeting');
      return;
    }
    
    setIsSubmitting(true);
    try {
      const response = await meetingsService.deleteMeeting(id);
      if (response.success) {
        showToast.success('Meeting deleted successfully!');
        fetchMeetings();
      } else {
        showToast.error(response.error || 'Failed to delete meeting');
      }
    } catch {
      showToast.error('An error occurred while deleting the meeting');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="p-4 sm:p-8 md:p-12">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-4xl font-bold text-[#0b1320]">Meetings</h1>
          {canScheduleMeetings && (
          <Button variant="primary" onClick={() => setModalOpen(true)}>
            <span className="text-xl mr-2">+</span>Schedule Meeting
          </Button>
          )}
        </div>
        <MeetingsTabs activeTab={activeTab} onTabChange={setActiveTab} />
        {!user ? (
          <div className="flex justify-center items-center mt-8">
            <div className="text-lg text-gray-600">Loading user information...</div>
          </div>
        ) : loading ? (
          <div className="py-12">
            <Loader size="lg" variant="default" />
            <p className="text-center text-gray-500 mt-4">Loading meetings...</p>
          </div>
        ) : (
          <>
            {activeTab === "Upcoming" && (
              <div>
                {scopedMeetings.filter(meeting => meeting.status === 'Scheduled').length === 0 ? (
                  <div className="text-center py-8 text-gray-600">
                    No upcoming meetings found.
                  </div>
                  //
                ) : (
                  scopedMeetings
                    .filter(meeting => meeting.status === 'Scheduled')
                    .map(meeting => {
                      // Debug: Log date and endTime values
                      // Defensive: check for 24-hour format
                      const time24hRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
                      if (!time24hRegex.test(meeting.endTime)) {
                        console.error('Invalid endTime format (should be 24-hour HH:mm):', meeting.endTime, 'for meeting', meeting.title);
                        return null; // Skip rendering this meeting
                      }
                      // Determine if meeting is overdue using local date/time
                      const now = new Date();
                      const baseDate = new Date(meeting.date);
                      const [endHour, endMinute] = meeting.endTime.split(':').map(Number);
                      const meetingEnd = new Date(baseDate);
                      meetingEnd.setHours(endHour, endMinute, 0, 0);
                      const isOverdue = meetingEnd.getTime() < now.getTime();
                      return (
                        <div key={meeting._id} ref={scrollToTargetRef(meeting._id)} className={targetHighlightClass(meeting._id)}>
                          <MeetingCard
                            meeting={meeting}
                            onEdit={e => {
                              e.stopPropagation();
                              if (isOverdue) {
                                handleCompleteMeeting(meeting);
                              } else {
                                handleEditMeeting(meeting);
                              }
                            }}
                            onDelete={handleDeleteMeeting}
                            currentUserId={user?.id}
                          />
                        </div>
                      );
                    })
                )}
              </div>
            )}
            {activeTab === "Past Meetings" && (
              <div>
                {(() => {
                  const pastMeetings = scopedMeetings.filter(meeting => meeting.status === 'Completed' || meeting.status === 'Cancelled');
                  
                  return pastMeetings.length === 0 ? (
                    <div className="text-center py-8 text-gray-600">
                      No past meetings found.
                    </div>
                  ) : (
                    pastMeetings.map(meeting => (
                      <div key={meeting._id} ref={scrollToTargetRef(meeting._id)} className={targetHighlightClass(meeting._id)}>
                        <PastMeetingCard
                          meeting={meeting}
                          onEdit={canEditMeeting(meeting) ? () => handleCompleteMeeting(meeting) : undefined}
                          onDelete={canDeletePastMeeting() ? () => handleDeleteMeeting(meeting._id) : undefined}
                          autoOpenMinutes={autoOpenMinutes && meeting._id === targetMeetingId}
                        />
                      </div>
                    ))
                  );
                })()}
              </div>
            )}
            {activeTab === "Calendar View" && <CalendarViewCard meetings={scopedMeetings} />}
          </>
        )}
        <NewMeetingModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          onSubmit={handleScheduleMeeting}
          consortia={consortia}
          rawConsortia={rawConsortia}
          organizations={organizations}
          isSubmitting={isSubmitting}
        />
        {/* Edit Meeting Modal */}
        {editingMeeting && (
          <NewMeetingModal
            open={editModalOpen}
            onClose={() => { setEditModalOpen(false); setEditingMeeting(null); }}
            onSubmit={handleUpdateMeeting}
            consortia={consortia}
            rawConsortia={rawConsortia}
            organizations={organizations}
            isSubmitting={isSubmitting}
            initialValues={{
              title: editingMeeting.title,
              date: editingMeeting.date ? new Date(editingMeeting.date).toISOString().split('T')[0] : '',
              startTime: editingMeeting.startTime,
              endTime: editingMeeting.endTime,
              meetingType: editingMeeting.meetingType,
              location: editingMeeting.location,
              meetingLink: editingMeeting.meetingLink || '',
              agenda: editingMeeting.agenda,
              consortium: editingMeeting.consortium[0]?._id || '',
              organization: editingMeeting.organization.map(org => String(org._id)),
              attendees: editingMeeting.attendees.map(a => String(a.id || a._id)),
              links: editingMeeting.links || [],
            }}
            editMode={true}
          />
        )}
        {/* Complete Meeting Modal */}
        {completingMeeting && (
          <CompleteMeetingModal
            open={completeModalOpen}
            onClose={() => { setCompleteModalOpen(false); setCompletingMeeting(null); }}
            onSubmit={handleCompleteMeetingSubmit}
            attendees={completingMeeting.attendees.map(a => ({ id: String(a.id || a._id), name: a.name }))}
            isSubmitting={isSubmitting}
            initialMinutes={completingMeeting.minutes || ''}
            initialActionItems={completingMeeting.actionItems.map((ai) => {
              const raw = ai as any;
              const primaryId: string =
                typeof raw.assignedTo === 'string'
                  ? raw.assignedTo
                  : raw.assignedTo && typeof raw.assignedTo === 'object'
                  ? (raw.assignedTo.id || raw.assignedTo._id || '')
                  : '';
              const additionalIds: string[] = (raw.additionalAssignees || []).map((a: any) =>
                typeof a === 'string' ? a : (a?.id || a?._id || '')
              ).filter(Boolean);
              const assignedTo = [...new Set([primaryId, ...additionalIds].filter(Boolean))];
              return {
                title: raw.title || '',
                description: raw.description || '',
                assignedTo,
                deadline: raw.deadline
                  ? new Date(raw.deadline).toISOString().split('T')[0]
                  : new Date().toISOString().split('T')[0],
              };
            })}
            initialLinks={completingMeeting.links || []}
            meetingDate={completingMeeting.date}
          />
        )}
      </div>
    </Layout>
  );
}

export default function MeetingsPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <MeetingsContent />
    </Suspense>
  );
} 