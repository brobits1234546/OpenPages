export type NotificationCategory = 'download' | 'library' | 'info';

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  createdAt: number;
  read: boolean;
  actionSection?: 'downloads' | 'my-library' | 'history';
  bookId?: string;
}

const STORAGE_KEY = 'openpages_notifications_v1';
const MAX_NOTIFICATIONS = 40;

type Listener = (items: AppNotification[]) => void;
const listeners = new Set<Listener>();

function readStoredNotifications(): AppNotification[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AppNotification[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.title === 'string')
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, MAX_NOTIFICATIONS);
  } catch {
    return [];
  }
}

function writeStoredNotifications(items: AppNotification[]): void {
  const trimmed = items.slice(0, MAX_NOTIFICATIONS);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
  for (const listener of listeners) {
    listener(trimmed);
  }
}

export function getNotifications(): AppNotification[] {
  return readStoredNotifications();
}

export function subscribeNotifications(listener: Listener): () => void {
  listeners.add(listener);
  listener(readStoredNotifications());
  return () => {
    listeners.delete(listener);
  };
}

export function addNotification(
  input: Omit<AppNotification, 'id' | 'createdAt' | 'read'>
): AppNotification {
  const entry: AppNotification = {
    ...input,
    id:
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `notif-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
    read: false,
  };
  const current = readStoredNotifications();
  writeStoredNotifications([entry, ...current]);
  return entry;
}

export function markNotificationRead(id: string): void {
  const current = readStoredNotifications();
  let changed = false;
  const next = current.map((item) => {
    if (item.id === id && !item.read) {
      changed = true;
      return { ...item, read: true };
    }
    return item;
  });
  if (changed) {
    writeStoredNotifications(next);
  }
}

export function markAllNotificationsRead(): void {
  const current = readStoredNotifications();
  const hasUnread = current.some((item) => !item.read);
  if (!hasUnread) return;
  writeStoredNotifications(current.map((item) => ({ ...item, read: true })));
}

export function removeNotification(id: string): void {
  const current = readStoredNotifications();
  const next = current.filter((item) => item.id !== id);
  if (next.length !== current.length) {
    writeStoredNotifications(next);
  }
}

export function clearAllNotifications(): void {
  writeStoredNotifications([]);
}
