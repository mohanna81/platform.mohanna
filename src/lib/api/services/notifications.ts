import { apiClient } from '@/lib/api/client';

export type NotificationType =
  | 'risk_approved'
  | 'risk_rejected'
  | 'risk_closed'
  | 'risk_submitted'
  | 'new_meeting'
  | 'new_action_item'
  | 'action_item_comment'
  | 'action_item_reply'
  | 'action_item_complete'
  | 'meeting_minutes'
  | 'mitigation_status_change'
  | 'new_mitigation_measure'
  | 'risk_owner_assigned'
  | 'risk_triggered';

export interface AppNotification {
  _id: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string;
  read: boolean;
  createdAt: string;
  entityId?: string;
  entityModel?: string;
  // Which of the recipient's roles this was generated for -- null/absent
  // means it shows regardless of which role is currently active.
  roleContext?: string | null;
}

export interface NotificationsResult {
  notifications: AppNotification[];
  unreadCount: number;
}

export const notificationsService = {
  getNotifications: (userId: string) =>
    apiClient.get<{ success: boolean; data: NotificationsResult }>(
      `/notifications?userId=${userId}`
    ),

  markAsRead: (notificationId: string, userId: string) =>
    apiClient.patch(`/notifications/${notificationId}/read?userId=${userId}`),

  markAllAsRead: (userId: string) =>
    apiClient.patch(`/notifications/read-all?userId=${userId}`),

  deleteNotification: (notificationId: string, userId: string) =>
    apiClient.delete(`/notifications/${notificationId}?userId=${userId}`),

  getMitigationNotifications: (userId: string) =>
    apiClient.get<{ success: boolean; data: NotificationsResult }>(
      `/notifications?userId=${userId}&type=mitigation_status_change`
    ),
};
