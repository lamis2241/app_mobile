// src/services/notificationApi.ts
import API from "./api";

// ─── Types ────────────────────────────────────────────────────────────────────
export interface Notification {
  id: string;
  recordLabel: string;
  title: string;
  number: string;
  notification_type: string;
  notification_status: string;
  createdtime: string;
  assigned_user_id: string;
}

export interface NotificationsResponse {
  notifications: Notification[];
  unreadCount: number;
  total: number;
}

// ─── getNotifications ─────────────────────────────────────────────────────────
export async function getNotifications(
  offset = 0,
  limit = 50
): Promise<NotificationsResponse> {
  const res = await API.get(`/Notification/RecordsList`, {
    params: { offset, limit },
  });

  const rawRecords = res.data?.result?.records;
  if (!rawRecords || typeof rawRecords !== "object") {
    return { notifications: [], unreadCount: 0, total: 0 };
  }

  const entries = Object.entries(rawRecords);
  if (entries.length === 0) {
    return { notifications: [], unreadCount: 0, total: 0 };
  }

  const notifications: Notification[] = entries.map(([id, record]: [string, any]) => ({
    id,
    recordLabel:         record.recordLabel         ?? "",
    title:               record.title               ?? "",
    number:              record.number              ?? "",
    notification_type:   record.notification_type   ?? "",
    notification_status: record.notification_status ?? "Non lu",
    createdtime:         record.createdtime         ?? "",
    assigned_user_id:    record.assigned_user_id    ?? "",
  }));

  const unreadCount = notifications.filter(
    (n) => n.notification_status === "Non lu"
  ).length;

  return { notifications, unreadCount, total: notifications.length };
}

// ─── markNotificationAsRead ───────────────────────────────────────────────────
export async function markNotificationAsRead(id: string): Promise<boolean> {
  try {
    const res = await API.put(`/Notification/Record/${id}`, {
      notification_status: "Lu",
    });
    return res.data?.status === 1;
  } catch (e: any) {
    console.warn("[markNotificationAsRead] erreur:", e?.message);
    return false;
  }
}

// ─── markAllNotificationsAsRead ───────────────────────────────────────────────
export async function markAllNotificationsAsRead(): Promise<boolean> {
  try {
    const res = await API.put(`/Notification/MarkAllAsRead`, {});
    return res.data?.status === 1;
  } catch (e: any) {
    console.warn("[markAllNotificationsAsRead] erreur:", e?.message);
    return false;
  }
}