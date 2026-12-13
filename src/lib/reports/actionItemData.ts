import { actionItemsService, ActionItem } from '@/lib/api/services/actionitems';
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

/** Every action item visible to this Facilitator -- same union of
 *  "in one of my consortia" OR "assigned to me/my org directly" that
 *  DashboardStatsGrid.tsx's facilitator branch and the Action Items page
 *  already use, gated by the item's own consortium tags intersecting the
 *  header's global consortium filter (the same final gate both of those
 *  already apply, so an item reached only through direct assignment still
 *  respects the filter). */
export async function fetchFacilitatorActionItems(user: AuthUser, effectiveConsortiumIds: string[]): Promise<ActionItem[]> {
  const response = await actionItemsService.getActionItems();
  if (!response.success || !response.data?.data) return [];

  const userConsortiaIds = (user.consortia || []).map(String);
  const userId = user.id;
  const userOrganizationId = user.organizationId;

  return response.data.data.filter((item) => {
    const itemConsortiumIds = Array.isArray(item.consortium)
      ? item.consortium.map((c) => getEntityId(c)).filter(Boolean)
      : [getEntityId(item.consortium)].filter(Boolean);
    if (itemConsortiumIds.length > 0 && !itemConsortiumIds.some((id) => effectiveConsortiumIds.includes(id))) {
      return false;
    }

    const isInConsortium = itemConsortiumIds.some((id) => userConsortiaIds.includes(id));
    if (isInConsortium) return true;

    if (item.assignToModel === 'User') {
      const assignedUserId = typeof item.assignTo === 'object' ? getEntityId(item.assignTo) : item.assignTo;
      if (assignedUserId === userId) return true;
    }

    if (item.assignToModel === 'Organization') {
      const assignedOrgId = typeof item.assignTo === 'object' ? getEntityId(item.assignTo) : item.assignTo;
      if (userOrganizationId && userOrganizationId === assignedOrgId) return true;
    }

    if (item.assignToUser) {
      const assignedUserId = typeof item.assignToUser === 'object' ? getEntityId(item.assignToUser) : item.assignToUser;
      if (assignedUserId === userId) return true;
    }

    if (Array.isArray(item.organizationUser)) {
      const orgUserIds = item.organizationUser.map((u) => getEntityId(u)).filter(Boolean);
      if (orgUserIds.includes(userId)) return true;
    }

    if (Array.isArray(item.organization)) {
      const orgIds = item.organization.map((o) => getEntityId(o)).filter(Boolean);
      if (userOrganizationId && orgIds.includes(userOrganizationId)) return true;
    }

    const additionalAssignees = (item as unknown as { additionalAssignees?: unknown[] }).additionalAssignees;
    if (Array.isArray(additionalAssignees)) {
      const additionalIds = additionalAssignees.map((a) => getEntityId(a)).filter(Boolean);
      if (additionalIds.includes(userId)) return true;
    }

    return false;
  });
}

export function actionItemConsortiumNames(item: ActionItem): string {
  const consortium = item.consortium;
  const list = Array.isArray(consortium) ? consortium : [consortium];
  return list.map((c) => (typeof c === 'object' && c ? c.name : '')).filter(Boolean).join(', ');
}

export function actionItemAssigneeName(item: ActionItem): string {
  if (item.assignToModel === 'Organization' && Array.isArray(item.organization)) {
    return item.organization.map((o) => (typeof o === 'object' ? o.name : o)).filter(Boolean).join(', ');
  }
  return typeof item.assignTo === 'object' && item.assignTo ? item.assignTo.name : String(item.assignTo || '');
}

export function isActionItemOverdue(item: ActionItem): boolean {
  if (item.status === 'Complete') return false;
  if (!item.implementationDate) return false;
  return new Date(item.implementationDate).getTime() < Date.now();
}
