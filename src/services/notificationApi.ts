import API from "./api";

// ─── Helper ───────────────────────────────────────────────────────────────────
function extractValue(field: any): string {
  if (!field) return "";
  if (typeof field === "string") return field;
  if (typeof field === "object") return field.value ?? field.raw ?? "";
  return String(field);
}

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

export interface NotificationDetail {
  id: string;
  recordLabel: string;
  title: string;
  number: string;
  notification_type: string;
  notification_status: string;
  createdtime: string;
  assigned_user_id: string;
  link: string;
  process: string;
  category: string;
  subprocess: string;
  description: string;
  smcreatorid: string;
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
    recordLabel:         extractValue(record.recordLabel)         || "",
    title:               extractValue(record.title)               || "",
    number:              extractValue(record.number)              || "",
    notification_type:   extractValue(record.notification_type)   || "",
    notification_status: extractValue(record.notification_status) || "Non lu",
    createdtime:         extractValue(record.createdtime)         || "",
    assigned_user_id:    extractValue(record.assigned_user_id)    || "",
  }));

  const unreadCount = notifications.filter(
    (n) => n.notification_status === "Non lu"
  ).length;

  return { notifications, unreadCount, total: notifications.length };
}

// ─── getNotificationDetail ────────────────────────────────────────────────────
export async function getNotificationDetail(id: string): Promise<NotificationDetail | null> {
  try {
    const res = await API.get(`/Notification/Record/${id}`);
    if (res.data?.status !== 1 || !res.data?.result) return null;

    const r = res.data.result;
    const d = r.data;

    return {
      id:                  String(r.id              ?? id),
      recordLabel:         r.name                   ?? "",
      title:               extractValue(d.title),
      number:              extractValue(d.number),
      notification_type:   extractValue(d.notification_type),
      notification_status: extractValue(d.notification_status),
      createdtime:         extractValue(d.createdtime),
      assigned_user_id:    extractValue(d.assigned_user_id),
      link:                extractValue(d.link),
      process:             extractValue(d.process),
      category:            extractValue(d.category),
      subprocess:          extractValue(d.subprocess),
      description:         extractValue(d.description),
      smcreatorid:         extractValue(d.smcreatorid),
    };
  } catch (e: any) {
    console.warn("[getNotificationDetail] erreur:", e?.message);
    return null;
  }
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

// ─── deleteNotification ───────────────────────────────────────────────────────
export async function deleteNotification(id: string): Promise<boolean> {
  try {
    const res = await API.delete(`/Notification/Record/${id}`);
    return res.data?.status === 1;
  } catch (e: any) {
    console.warn("[deleteNotification] erreur:", e?.message);
    return false;
  }
}