import { Risk } from '@/lib/api/services/risks';
import { ActionItem } from '@/lib/api/services/actionitems';
import { Meeting } from '@/lib/api/services/meetings';
import { ReportColumn } from './types';
import { riskConsortiumNames, riskOrganizationNames, riskHighPriority } from './riskData';
import { actionItemConsortiumNames, actionItemAssigneeName, isActionItemOverdue } from './actionItemData';
import { meetingConsortiumNames, meetingOrganizationNames, meetingAttendeeNames } from './meetingData';

const formatDate = (value?: string | null) => (value ? new Date(value).toLocaleDateString() : '');

export const RISK_COLUMNS: ReportColumn<Risk>[] = [
  { key: 'code', label: 'Code', value: (r) => r.code || '' },
  { key: 'title', label: 'Title', value: (r) => r.title },
  { key: 'status', label: 'Status', value: (r) => r.status },
  { key: 'category', label: 'Category', value: (r) => r.category },
  { key: 'consortium', label: 'Consortium', value: riskConsortiumNames },
  { key: 'organization', label: 'Organization', value: riskOrganizationNames },
  { key: 'likelihood', label: 'Likelihood', value: (r) => r.likelihood || '' },
  { key: 'severity', label: 'Severity', value: (r) => r.severity || '' },
  { key: 'highPriority', label: 'High Priority', value: (r) => (riskHighPriority(r) ? 'Yes' : 'No') },
  { key: 'triggerStatus', label: 'Trigger Status', value: (r) => r.triggerStatus || '' },
  { key: 'statement', label: 'Statement', value: (r) => r.statement },
  { key: 'triggerIndicator', label: 'Trigger Indicator', value: (r) => r.triggerIndicator },
  { key: 'mitigationMeasures', label: 'Mitigation Measures', value: (r) => r.mitigationMeasures },
  { key: 'preventiveMeasures', label: 'Preventive Measures', value: (r) => r.preventiveMeasures || '' },
  { key: 'reactiveMeasures', label: 'Reactive Measures', value: (r) => r.reactiveMeasures || '' },
  { key: 'createdBy', label: 'Created By', value: (r) => r.createdBy?.name || '' },
  { key: 'createdAt', label: 'Created', value: (r) => formatDate(r.createdAt) },
];

export const ACTION_ITEM_COLUMNS: ReportColumn<ActionItem>[] = [
  { key: 'title', label: 'Title', value: (a) => a.title },
  { key: 'status', label: 'Status', value: (a) => a.status },
  { key: 'overdue', label: 'Overdue', value: (a) => (isActionItemOverdue(a) ? 'Yes' : 'No') },
  { key: 'consortium', label: 'Consortium', value: actionItemConsortiumNames },
  { key: 'assignedTo', label: 'Assigned To', value: actionItemAssigneeName },
  { key: 'implementationDate', label: 'Implementation Date', value: (a) => formatDate(a.implementationDate) },
  { key: 'description', label: 'Description', value: (a) => a.description },
  { key: 'createdAt', label: 'Created', value: (a) => formatDate(a.createdAt) },
];

export const MEETING_COLUMNS: ReportColumn<Meeting>[] = [
  { key: 'title', label: 'Title', value: (m) => m.title },
  { key: 'status', label: 'Status', value: (m) => m.status },
  { key: 'meetingType', label: 'Type', value: (m) => m.meetingType },
  { key: 'date', label: 'Date', value: (m) => formatDate(m.date) },
  { key: 'startTime', label: 'Start Time', value: (m) => m.startTime || '' },
  { key: 'endTime', label: 'End Time', value: (m) => m.endTime || '' },
  { key: 'location', label: 'Location', value: (m) => m.location || '' },
  { key: 'consortium', label: 'Consortium', value: meetingConsortiumNames },
  { key: 'organization', label: 'Organization', value: meetingOrganizationNames },
  { key: 'attendees', label: 'Attendees', value: meetingAttendeeNames },
  { key: 'agenda', label: 'Agenda', value: (m) => m.agenda || '' },
  { key: 'minutes', label: 'Minutes', value: (m) => m.minutes || '' },
];
