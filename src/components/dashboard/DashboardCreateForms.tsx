'use client';
import React, { useCallback, useEffect, useState } from 'react';
import NewMeetingModal from '@/components/meetings/NewMeetingModal';
import AssignActionModal, { type AssignActionFormData } from '@/components/action-items/AssignActionModal';
import { meetingsService, type CreateMeetingRequest } from '@/lib/api/services/meetings';
import { actionItemsService, type CreateActionItemRequest } from '@/lib/api/services/actionitems';
import { fetchConsortiaByRole, type Consortium } from '@/lib/api/services/consortia';
import { fetchOrganizationsByRole, organizationsService, type Organization } from '@/lib/api/services/organizations';
import { userService, type User } from '@/lib/api/services/auth';
import { userBelongsToConsortium } from '@/lib/utils/multiRole';
import { getUserTimezone } from '@/lib/utils/timezone';
import { authStorage } from '@/lib/utils/authStorage';
import { showToast } from '@/lib/utils/toast';
import { useAuth } from '@/lib/auth/AuthContext';

// The dashboard's "Schedule Review Meeting" and "Create Follow-up Action"
// buttons open the same forms as the Meetings and Action Items pages, here
// on the dashboard. The option loading, checks and create request below
// mirror app/meetings/page.tsx (handleScheduleMeeting) and
// app/action-items/page.tsx (handleSubmitAssign) -- keep them in step.

interface FormProps {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
}

export const ScheduleMeetingFromDashboard = ({ open, onClose, onCreated }: FormProps) => {
  const { user } = useAuth();
  const [consortia, setConsortia] = useState<{ id: string; name: string }[]>([]);
  const [rawConsortia, setRawConsortia] = useState<Consortium[]>([]);
  const [organizations, setOrganizations] = useState<{ id: string; name: string }[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !user) return;
    let cancelled = false;
    fetchConsortiaByRole(user).then((list) => {
      if (cancelled) return;
      setRawConsortia(list);
      setConsortia(list.map((c) => ({ id: c.id || c._id, name: c.name })));
    });
    fetchOrganizationsByRole(user)
      .then((list) => { if (!cancelled) setOrganizations(list.map((o: Organization) => ({ id: o.id || o._id, name: o.name }))); })
      .catch(() => showToast.error('Failed to load organizations'));
    return () => { cancelled = true; };
  }, [open, user]);

  const handleSubmit = async (meetingData: CreateMeetingRequest) => {
    if (!meetingData.title.trim()) { showToast.error('Meeting title is required'); return; }
    if (!meetingData.date) { showToast.error('Meeting date is required'); return; }
    if (!meetingData.startTime || !meetingData.endTime) { showToast.error('Start time and end time are required'); return; }
    if (meetingData.meetingType === 'Virtual' && !meetingData.meetingLink?.trim()) { showToast.error('Meeting link is required for virtual meetings'); return; }
    if (meetingData.meetingType === 'Physical' && !meetingData.location?.trim()) { showToast.error('Meeting location is required for physical meetings'); return; }
    if (!meetingData.consortium) { showToast.error('Please select a consortium'); return; }
    if (!meetingData.attendees || meetingData.attendees.length === 0) { showToast.error('At least one attendee is required'); return; }
    if (!meetingData.attendees.includes(user?.id || '')) { showToast.error('You must be included as an attendee'); return; }

    setIsSubmitting(true);
    try {
      const payload = { ...meetingData, createdBy: user?.id, timezone: getUserTimezone() };
      const response = await meetingsService.createMeeting(payload);
      if (response.success) {
        showToast.success('Meeting scheduled successfully!');
        onClose();
        onCreated?.();
      } else {
        showToast.error(response.error || 'Failed to create meeting');
      }
    } catch {
      showToast.error('An unexpected error occurred while creating the meeting');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <NewMeetingModal
      open={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      consortia={consortia}
      rawConsortia={rawConsortia}
      organizations={organizations}
      isSubmitting={isSubmitting}
    />
  );
};

export const CreateActionItemFromDashboard = ({ open, onClose, onCreated }: FormProps) => {
  const { user } = useAuth();
  const [consortiumOptions, setConsortiumOptions] = useState<{ value: string; label: string }[]>([]);
  const [rawConsortia, setRawConsortia] = useState<Consortium[]>([]);
  const [orgOptions, setOrgOptions] = useState<{ value: string; label: string }[]>([]);
  const [userOptions, setUserOptions] = useState<{ value: string; label: string }[]>([]);

  useEffect(() => {
    if (!open || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const consortia: Consortium[] = await fetchConsortiaByRole(user);
        if (cancelled) return;
        setRawConsortia(consortia);
        setConsortiumOptions(consortia.map((c) => ({ value: c.id || c._id, label: c.name })));
      } catch { /* the form shows an empty list */ }
    })();
    (async () => {
      try {
        let orgs: Organization[] = await fetchOrganizationsByRole(user);
        if (!orgs || orgs.length === 0) {
          const all = await organizationsService.getOrganizations();
          if (all.success && Array.isArray(all.data?.data)) orgs = all.data.data;
        }
        if (!cancelled) setOrgOptions(orgs.map((o) => ({ value: o._id || o.id, label: o.name })));
      } catch { /* the form shows an empty list */ }
    })();
    return () => { cancelled = true; };
  }, [open, user]);

  // Facilitators and other non-org-scoped roles always appear once in the
  // consortium; only Organization User accounts are narrowed to the
  // selected organization(s).
  const handleFilterChange = useCallback(async (consortiumId: string, organizationIds: string[]) => {
    if (!consortiumId) { setUserOptions([]); return; }
    const orgIds = organizationIds.filter(Boolean);
    try {
      const res = await userService.getUsers();
      if (res.success && Array.isArray(res.data)) {
        setUserOptions(res.data
          .filter((u: User) => {
            if (!userBelongsToConsortium(u, consortiumId)) return false;
            if (orgIds.length > 0 && u.role === 'Organization User') {
              return Array.isArray(u.organizations) && orgIds.some((id) => u.organizations.includes(id));
            }
            return true;
          })
          .map((u: User) => ({ value: u.id || u._id, label: u.name })));
      } else {
        setUserOptions([]);
      }
    } catch {
      showToast.error('Failed to load users for selected consortium');
      setUserOptions([]);
    }
  }, []);

  const handleSubmit = async (form: AssignActionFormData) => {
    try {
      if (!form.assignTo || form.assignTo.length === 0) { showToast.error('Please select at least one organization to assign the action item to'); return; }
      if (!form.assignToUsers || form.assignToUsers.length === 0) { showToast.error('Please select at least one user to assign the action item to'); return; }
      if (form.date && form.date < new Date().toISOString().slice(0, 10)) { showToast.error('Implementation date cannot be in the past'); return; }

      const payload: CreateActionItemRequest = {
        title: form.title,
        description: form.description,
        consortium: form.consortium,
        assignTo: form.assignToUsers[0],
        assignToModel: 'User',
        organization: form.assignTo,
        organizationUser: form.assignToUsers,
        implementationDate: form.date ? new Date(`${form.date}T00:00:00`).toISOString() : form.date,
        status: 'In Progress',
        createdBy: authStorage.getUserId() || '',
        ...(form.relatedRisks && form.relatedRisks.length > 0 && { relatedRisks: form.relatedRisks }),
      };

      const res = await actionItemsService.createActionItem(payload);
      if (res.success) {
        showToast.success('Action item created successfully');
        onClose();
        onCreated?.();
      } else {
        showToast.error(res.message || 'Failed to create action item');
      }
    } catch {
      showToast.error('An error occurred while creating the action item');
    }
  };

  return (
    <AssignActionModal
      isOpen={open}
      onClose={onClose}
      onSubmit={handleSubmit}
      consortiumOptions={consortiumOptions}
      orgOptions={orgOptions}
      rawConsortia={rawConsortia}
      userOptions={userOptions}
      onFilterChange={handleFilterChange}
    />
  );
};
