import { readServerEnv } from './auth.ts';
import {
  BUILTIN_PRO_ACCOUNT_EMAIL,
  findDueUnfinishedBookReminders,
  markReadingReminderSent,
} from './db.ts';
import {
  isSmtpConfigured,
  sendUnfinishedBooksReminderEmail,
} from './email.ts';

const SWEEP_INTERVAL_MS = 60 * 60 * 1000; // Check every 60 minutes
const INITIAL_BOOT_DELAY_MS = 45 * 1000; // First sweep 45s after server boot

let lastObservedOrigin = '';
let schedulerStarted = false;
let sweepInProgress = false;

export function rememberPublicOrigin(rawOrigin: string | undefined): void {
  if (!rawOrigin) return;
  try {
    const parsed = new URL(rawOrigin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return;
    const isLocal =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '0.0.0.0';
    // Prefer keeping a real public https origin over localhost if we already saw one
    if (isLocal && lastObservedOrigin && !lastObservedOrigin.includes('localhost')) {
      return;
    }
    lastObservedOrigin = parsed.origin;
  } catch {
    // Ignore malformed origin strings
  }
}

export function resolvePublicAppOrigin(preferredOrigin?: string): string {
  const envUrl = readServerEnv('APP_URL');
  if (envUrl && envUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall through
    }
  }

  if (preferredOrigin) {
    try {
      const parsed = new URL(preferredOrigin);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall through
    }
  }

  if (lastObservedOrigin) {
    return lastObservedOrigin;
  }

  return 'http://localhost:3000';
}

export function buildReadingHistoryUrl(preferredOrigin?: string): string {
  const origin = resolvePublicAppOrigin(preferredOrigin);
  return `${origin}/?section=history`;
}

export interface ReminderSweepResult {
  checkedUsers: number;
  sentCount: number;
  failedCount: number;
  skippedReason?: string;
}

export async function processDueReadingReminders(
  preferredOrigin?: string
): Promise<ReminderSweepResult> {
  if (!isSmtpConfigured()) {
    return {
      checkedUsers: 0,
      sentCount: 0,
      failedCount: 0,
      skippedReason: 'smtp_not_configured',
    };
  }

  if (sweepInProgress) {
    return {
      checkedUsers: 0,
      sentCount: 0,
      failedCount: 0,
      skippedReason: 'already_running',
    };
  }

  sweepInProgress = true;
  let checkedUsers = 0;
  let sentCount = 0;
  let failedCount = 0;

  try {
    const dueCandidates = await findDueUnfinishedBookReminders(Date.now());
    checkedUsers = dueCandidates.length;
    const historyUrl = buildReadingHistoryUrl(preferredOrigin);

    for (const candidate of dueCandidates) {
      if (candidate.email.toLowerCase() === BUILTIN_PRO_ACCOUNT_EMAIL) {
        continue;
      }
      try {
        await sendUnfinishedBooksReminderEmail({
          to: candidate.email,
          name: candidate.name,
          books: candidate.books,
          readingHistoryUrl: historyUrl,
          intervalDays: candidate.intervalDays,
        });
        await markReadingReminderSent(
          candidate.userId,
          candidate.books.map((b) => b.bookId),
          Date.now()
        );
        sentCount += 1;
      } catch (err) {
        failedCount += 1;
        console.error('[reading-reminders] Failed to send reminder email:', err);
      }
    }
  } catch (err) {
    console.error('[reading-reminders] Sweep failed:', err);
  } finally {
    sweepInProgress = false;
  }

  return { checkedUsers, sentCount, failedCount };
}

export function startReadingReminderScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const bootTimer = setTimeout(() => {
    void processDueReadingReminders().then((res) => {
      if (res.sentCount > 0) {
        console.log(
          `[reading-reminders] Sent ${res.sentCount} unfinished-book reminder email(s).`
        );
      }
    });
  }, INITIAL_BOOT_DELAY_MS);
  bootTimer.unref?.();

  const recurringTimer = setInterval(() => {
    void processDueReadingReminders().then((res) => {
      if (res.sentCount > 0) {
        console.log(
          `[reading-reminders] Sent ${res.sentCount} unfinished-book reminder email(s).`
        );
      }
    });
  }, SWEEP_INTERVAL_MS);
  recurringTimer.unref?.();
}
