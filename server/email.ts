import nodemailer, { type Transporter } from 'nodemailer';
import { readServerEnv, type AuthProvider } from './auth.ts';

let cachedTransporter: Transporter | null = null;

export function getSupportEmailAddress(): string {
  return (
    readServerEnv('SUPPORT_EMAIL') ||
    readServerEnv('SMTP_USER') ||
    'openpagesnetwork.team@gmail.com'
  );
}

export function isSmtpConfigured(): boolean {
  return Boolean(readServerEnv('SMTP_USER') && readServerEnv('SMTP_APP_PASSWORD'));
}

function getTransporter(): Transporter {
  if (cachedTransporter) return cachedTransporter;

  const user = readServerEnv('SMTP_USER');
  const pass = readServerEnv('SMTP_APP_PASSWORD');

  if (!user || !pass) {
    throw new Error('SMTP credentials are not configured on the server.');
  }

  cachedTransporter = nodemailer.createTransport({
    service: 'gmail',
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
    auth: {
      user,
      pass,
    },
  });

  return cachedTransporter;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function summarizeUserAgent(rawUa?: string): string {
  const ua = (rawUa || '').trim();
  if (!ua) return 'Web browser';

  let browser = 'Web browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = '';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return os ? `${browser} on ${os}` : browser;
}

function formatLoginTimestamp(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
      timeZoneName: 'short',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toUTCString();
  }
}

export async function sendOtpEmail(options: {
  to: string;
  name?: string;
  code: string;
  purpose: 'signup' | 'reset';
}): Promise<void> {
  const transporter = getTransporter();
  const sender = readServerEnv('SMTP_USER');
  const supportEmail = getSupportEmailAddress();

  const firstName = (options.name || options.to.split('@')[0] || 'Reader')
    .trim()
    .split(/\s+/)[0];

  const subject =
    options.purpose === 'signup'
      ? `${options.code} is your OpenPages verification code`
      : `${options.code} — Reset your OpenPages password`;

  const headline =
    options.purpose === 'signup'
      ? 'Verify your new account'
      : 'Reset your password';

  const leadCopy =
    options.purpose === 'signup'
      ? 'Use the 6-digit verification code below to finish setting up your OpenPages reading library.'
      : 'Enter the 6-digit verification code below to choose a new password for your OpenPages account.';

  const safeFirstName = escapeHtml(firstName);
  const safeCode = escapeHtml(options.code);
  const safeSupportEmail = escapeHtml(supportEmail);
  const safeHeadline = escapeHtml(headline);
  const safeLead = escapeHtml(leadCopy);

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F4F1EC;color:#141414;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F4F1EC;padding:40px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #E2DCD3;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:28px 34px 20px;border-bottom:1px solid #EFECE6;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="font-size:23px;font-weight:800;letter-spacing:-0.04em;color:#141414;line-height:1;">
                      OpenPages<span style="color:#00A9B5;">.</span>
                    </td>
                    <td align="right" style="font-size:12px;font-weight:600;color:#6E685F;">
                      Security Verification
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td style="padding:32px 34px 28px;">
                <h1 style="margin:0 0 12px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.25;font-weight:700;color:#141414;">
                  ${safeHeadline}
                </h1>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.65;color:#3C3934;">
                  Hi ${safeFirstName},<br /><br />
                  ${safeLead}
                </p>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px;">
                  <tr>
                    <td align="center" style="background-color:#F8F6F2;border:1px solid #DDD6CB;border-radius:10px;padding:22px 16px;">
                      <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#6E685F;margin-bottom:8px;">
                        One-Time Code
                      </div>
                      <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:34px;font-weight:800;letter-spacing:0.24em;color:#141414;line-height:1.1;padding-left:8px;">
                        ${safeCode}
                      </div>
                    </td>
                  </tr>
                </table>

                <p style="margin:0 0 8px;font-size:13.5px;line-height:1.55;color:#555049;">
                  This code expires in <strong>10 minutes</strong> and can only be used once.
                </p>
                <p style="margin:0;font-size:13.5px;line-height:1.55;color:#6E685F;">
                  If you did not request this verification code, you can safely ignore this message—your account stays protected.
                </p>
              </td>
            </tr>

            <tr>
              <td style="padding:20px 34px 26px;background-color:#FAF8F5;border-top:1px solid #EFECE6;">
                <p style="margin:0 0 6px;font-size:13px;line-height:1.5;color:#4E4A43;">
                  Have a question or need help? Reply directly to this email or write to
                  <a href="mailto:${safeSupportEmail}" style="color:#008C96;font-weight:600;text-decoration:underline;">
                    ${safeSupportEmail}
                  </a>.
                </p>
                <p style="margin:0;font-size:12px;color:#8A8379;">
                  OpenPages Reading Network
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `OpenPages — ${headline}`,
    '',
    `Hi ${firstName},`,
    '',
    leadCopy,
    '',
    `Your 6-digit verification code: ${options.code}`,
    '',
    'This code expires in 10 minutes and can only be used once.',
    'If you did not request this code, you can safely ignore this email.',
    '',
    `Questions? Reply to this email or contact ${supportEmail}`,
  ].join('\n');

  await transporter.sendMail({
    from: `OpenPages <${sender}>`,
    to: options.to,
    replyTo: supportEmail,
    subject,
    text,
    html,
  });
}

export async function sendLoginNotificationEmail(options: {
  to: string;
  name?: string;
  provider: AuthProvider;
  loginAt: number;
  ipAddress?: string;
  userAgent?: string;
}): Promise<void> {
  const transporter = getTransporter();
  const sender = readServerEnv('SMTP_USER');
  const supportEmail = getSupportEmailAddress();

  const firstName = (options.name || options.to.split('@')[0] || 'Reader')
    .trim()
    .split(/\s+/)[0];

  const methodLabel =
    options.provider === 'Google'
      ? 'Google (via WorkOS)'
      : options.provider === 'Microsoft'
      ? 'Microsoft (via WorkOS)'
      : 'Email & Password';

  const formattedTime = formatLoginTimestamp(options.loginAt);
  const deviceSummary = summarizeUserAgent(options.userAgent);
  const cleanIp = (options.ipAddress || '').trim();

  const subject = `New sign-in to your OpenPages account (${methodLabel})`;
  const safeFirstName = escapeHtml(firstName);
  const safeEmail = escapeHtml(options.to);
  const safeMethod = escapeHtml(methodLabel);
  const safeTime = escapeHtml(formattedTime);
  const safeDevice = escapeHtml(deviceSummary);
  const safeIp = cleanIp ? escapeHtml(cleanIp) : '';
  const safeSupportEmail = escapeHtml(supportEmail);

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F4F1EC;color:#141414;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F4F1EC;padding:40px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #E2DCD3;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:28px 34px 20px;border-bottom:1px solid #EFECE6;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="font-size:23px;font-weight:800;letter-spacing:-0.04em;color:#141414;line-height:1;">
                      OpenPages<span style="color:#00A9B5;">.</span>
                    </td>
                    <td align="right" style="font-size:12px;font-weight:600;color:#6E685F;">
                      Sign-In Activity
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td style="padding:32px 34px 28px;">
                <h1 style="margin:0 0 12px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.25;font-weight:700;color:#141414;">
                  New sign-in to your library
                </h1>
                <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#3C3934;">
                  Hi ${safeFirstName},<br /><br />
                  We noticed a new sign-in to your OpenPages account. Here are the login details for your records:
                </p>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px;background-color:#F8F6F2;border:1px solid #DDD6CB;border-radius:10px;">
                  <tr>
                    <td style="padding:18px 20px;">
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="font-size:13.5px;line-height:1.6;color:#2E2B27;">
                        <tr>
                          <td style="padding:5px 0;color:#6E685F;width:130px;vertical-align:top;font-weight:600;">Account</td>
                          <td style="padding:5px 0;color:#141414;font-weight:600;">${safeEmail}</td>
                        </tr>
                        <tr>
                          <td style="padding:5px 0;color:#6E685F;vertical-align:top;font-weight:600;">Method</td>
                          <td style="padding:5px 0;color:#141414;">${safeMethod}</td>
                        </tr>
                        <tr>
                          <td style="padding:5px 0;color:#6E685F;vertical-align:top;font-weight:600;">Time</td>
                          <td style="padding:5px 0;color:#141414;">${safeTime}</td>
                        </tr>
                        <tr>
                          <td style="padding:5px 0;color:#6E685F;vertical-align:top;font-weight:600;">Device</td>
                          <td style="padding:5px 0;color:#141414;">${safeDevice}</td>
                        </tr>
                        ${
                          safeIp
                            ? `<tr>
                          <td style="padding:5px 0;color:#6E685F;vertical-align:top;font-weight:600;">IP Address</td>
                          <td style="padding:5px 0;color:#141414;font-family:'SFMono-Regular',Consolas,monospace;font-size:12.5px;">${safeIp}</td>
                        </tr>`
                            : ''
                        }
                      </table>
                    </td>
                  </tr>
                </table>

                <p style="margin:0 0 8px;font-size:13.5px;line-height:1.55;color:#555049;">
                  If this was you, you do not need to do anything.
                </p>
                <p style="margin:0;font-size:13.5px;line-height:1.55;color:#6E685F;">
                  If you did not sign in just now, reset your password right away or contact our team at
                  <a href="mailto:${safeSupportEmail}" style="color:#008C96;font-weight:600;text-decoration:underline;">
                    ${safeSupportEmail}
                  </a>.
                </p>
              </td>
            </tr>

            <tr>
              <td style="padding:20px 34px 26px;background-color:#FAF8F5;border-top:1px solid #EFECE6;">
                <p style="margin:0 0 6px;font-size:13px;line-height:1.5;color:#4E4A43;">
                  Questions? Reply directly to this email or write to
                  <a href="mailto:${safeSupportEmail}" style="color:#008C96;font-weight:600;text-decoration:underline;">
                    ${safeSupportEmail}
                  </a>.
                </p>
                <p style="margin:0;font-size:12px;color:#8A8379;">
                  OpenPages Reading Network
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textLines = [
    'OpenPages — New Sign-In Activity',
    '',
    `Hi ${firstName},`,
    '',
    'We noticed a new sign-in to your OpenPages account. Login details:',
    `Account: ${options.to}`,
    `Method: ${methodLabel}`,
    `Time: ${formattedTime}`,
    `Device: ${deviceSummary}`,
    ...(cleanIp ? [`IP Address: ${cleanIp}`] : []),
    '',
    'If this was you, no action is needed.',
    `If this wasn't you, reset your password immediately or email ${supportEmail}.`,
  ];

  await transporter.sendMail({
    from: `OpenPages <${sender}>`,
    to: options.to,
    replyTo: supportEmail,
    subject,
    text: textLines.join('\n'),
    html,
  });
}

export async function sendSupportQuestionEmail(options: {
  fromName: string;
  fromEmail: string;
  subject: string;
  message: string;
}): Promise<void> {
  const transporter = getTransporter();
  const sender = readServerEnv('SMTP_USER');
  const supportEmail = getSupportEmailAddress();

  const safeName = escapeHtml(options.fromName);
  const safeEmail = escapeHtml(options.fromEmail);
  const safeSubject = escapeHtml(options.subject);
  const safeMessage = escapeHtml(options.message).replace(/\n/g, '<br />');

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:#F4F1EC;color:#141414;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2DCD3;border-radius:12px;">
      <tr>
        <td style="padding:22px 28px;border-bottom:1px solid #EFECE6;font-size:20px;font-weight:800;letter-spacing:-0.03em;">
          OpenPages<span style="color:#00A9B5;">.</span> <span style="font-size:13px;font-weight:600;color:#6E685F;margin-left:8px;">Reader Question</span>
        </td>
      </tr>
      <tr>
        <td style="padding:24px 28px;">
          <p style="margin:0 0 12px;font-size:14px;color:#4E4A43;">
            <strong>From:</strong> ${safeName} (${safeEmail})<br />
            <strong>Subject:</strong> ${safeSubject}
          </p>
          <div style="padding:16px;background-color:#F8F6F2;border:1px solid #E2DCD3;border-radius:8px;font-size:14.5px;line-height:1.6;color:#141414;">
            ${safeMessage}
          </div>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  await transporter.sendMail({
    from: `OpenPages Support <${sender}>`,
    to: supportEmail,
    replyTo: options.fromEmail,
    subject: `[OpenPages Support] ${options.subject}`,
    text: `From: ${options.fromName} <${options.fromEmail}>\nSubject: ${options.subject}\n\n${options.message}`,
    html,
  });
}

export interface UnfinishedBookReminderItem {
  title: string;
  author: string;
  chapterTitle?: string;
  pageIndex: number;
  totalPages: number;
  progressPct: number;
  updatedAt: number;
}

function sanitizeHttpUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fall back below
  }
  return 'http://localhost:3000/?section=history';
}

function describeIdleDuration(updatedAtMs: number): string {
  const diffDays = Math.max(0, Math.floor((Date.now() - updatedAtMs) / (24 * 60 * 60 * 1000)));
  if (diffDays === 0) return 'Read today';
  if (diffDays === 1) return 'Last read 1 day ago';
  return `Last read ${diffDays} days ago`;
}

export async function sendUnfinishedBooksReminderEmail(options: {
  to: string;
  name?: string;
  books: UnfinishedBookReminderItem[];
  readingHistoryUrl: string;
  intervalDays?: number;
}): Promise<void> {
  if (options.books.length === 0) return;

  const transporter = getTransporter();
  const sender = readServerEnv('SMTP_USER');
  const supportEmail = getSupportEmailAddress();
  const intervalDays = Math.max(1, options.intervalDays ?? 2);

  const firstName = (options.name || options.to.split('@')[0] || 'Reader')
    .trim()
    .split(/\s+/)[0];

  const featuredBooks = options.books.slice(0, 4);
  const topBook = featuredBooks[0];
  const remainingCount = Math.max(0, options.books.length - 1);

  const subject =
    remainingCount > 0
      ? `Continue reading "${topBook.title}" + ${remainingCount} more on OpenPages`
      : `Continue reading "${topBook.title}" on OpenPages`;

  const safeHistoryUrl = sanitizeHttpUrl(options.readingHistoryUrl);
  const safeHistoryUrlAttr = escapeHtml(safeHistoryUrl);
  const safeFirstName = escapeHtml(firstName);
  const safeSupportEmail = escapeHtml(supportEmail);

  const headline =
    featuredBooks.length === 1
      ? 'Your unfinished book is waiting'
      : `You have ${featuredBooks.length} unfinished books waiting`;

  const leadCopy =
    featuredBooks.length === 1
      ? `You left off on page ${topBook.pageIndex + 1} of ${topBook.totalPages} in "${topBook.title}". Jump back in whenever you have a few quiet minutes.`
      : 'Pick up right where you left off in your library. Here are the unfinished books currently in your Reading History:';

  const bookRowsHtml = featuredBooks
    .map((book) => {
      const safeTitle = escapeHtml(book.title);
      const safeAuthor = escapeHtml(book.author);
      const safeChapter = book.chapterTitle ? escapeHtml(book.chapterTitle) : '';
      const pct = Math.min(99, Math.max(1, Math.round(book.progressPct)));
      const idleLabel = escapeHtml(describeIdleDuration(book.updatedAt));
      return `
        <tr>
          <td style="padding:14px 16px;border-bottom:1px solid #EAE4DB;">
            <div style="font-family:Georgia,'Times New Roman',serif;font-size:16px;font-weight:700;color:#141414;line-height:1.3;">
              ${safeTitle}
            </div>
            <div style="font-size:13px;color:#555049;margin-top:2px;">
              ${safeAuthor}${safeChapter ? ` &middot; ${safeChapter}` : ''}
            </div>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:10px;">
              <tr>
                <td style="font-size:12px;font-weight:600;color:#4E4A43;">
                  Page ${book.pageIndex + 1} of ${book.totalPages} &middot; ${idleLabel}
                </td>
                <td align="right" style="font-size:12px;font-weight:700;color:#008C96;">
                  ${pct}%
                </td>
              </tr>
            </table>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:6px;background-color:#E5DFD6;border-radius:999px;overflow:hidden;">
              <tr>
                <td width="${pct}%" style="height:6px;background-color:#141414;font-size:0;line-height:0;">&nbsp;</td>
                <td width="${100 - pct}%" style="height:6px;font-size:0;line-height:0;">&nbsp;</td>
              </tr>
            </table>
          </td>
        </tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F4F1EC;color:#141414;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F4F1EC;padding:40px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:540px;background-color:#FFFFFF;border:1px solid #E2DCD3;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:26px 32px 20px;border-bottom:1px solid #EFECE6;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="font-size:23px;font-weight:800;letter-spacing:-0.04em;color:#141414;line-height:1;">
                      OpenPages<span style="color:#00A9B5;">.</span>
                    </td>
                    <td align="right" style="font-size:12px;font-weight:600;color:#6E685F;">
                      Reading Reminder
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td style="padding:30px 32px 26px;">
                <h1 style="margin:0 0 12px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.25;font-weight:700;color:#141414;">
                  ${escapeHtml(headline)}
                </h1>
                <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#3C3934;">
                  Hi ${safeFirstName},<br /><br />
                  ${escapeHtml(leadCopy)}
                </p>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 26px;background-color:#FAF8F5;border:1px solid #E2DCD3;border-radius:10px;overflow:hidden;">
                  ${bookRowsHtml}
                </table>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;">
                  <tr>
                    <td align="center">
                      <a
                        href="${safeHistoryUrlAttr}"
                        target="_blank"
                        rel="noopener noreferrer"
                        style="display:inline-block;padding:13px 26px;background-color:#141414;color:#F5F2EE;font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;letter-spacing:-0.01em;"
                      >
                        Go to Reading History &rarr;
                      </a>
                    </td>
                  </tr>
                </table>

                <p style="margin:0;font-size:12.5px;line-height:1.55;color:#6E685F;text-align:center;">
                  Or open this link directly:<br />
                  <a href="${safeHistoryUrlAttr}" style="color:#008C96;text-decoration:underline;word-break:break-all;">
                    ${safeHistoryUrlAttr}
                  </a>
                </p>
              </td>
            </tr>

            <tr>
              <td style="padding:20px 32px 26px;background-color:#FAF8F5;border-top:1px solid #EFECE6;">
                <p style="margin:0 0 6px;font-size:12.5px;line-height:1.5;color:#4E4A43;">
                  OpenPages sends a friendly reminder every ${intervalDays} days while you have unfinished books in progress. You can pause reminders anytime in Dashboard &rarr; Settings.
                </p>
                <p style="margin:0;font-size:12px;color:#8A8379;">
                  Need help? Contact
                  <a href="mailto:${safeSupportEmail}" style="color:#008C96;font-weight:600;text-decoration:underline;">
                    ${safeSupportEmail}
                  </a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textLines = [
    `OpenPages — ${headline}`,
    '',
    `Hi ${firstName},`,
    '',
    leadCopy,
    '',
    ...featuredBooks.map(
      (b) =>
        `- ${b.title} by ${b.author} (Page ${b.pageIndex + 1} of ${b.totalPages}, ${Math.round(b.progressPct)}% complete)`
    ),
    '',
    `Go to Reading History: ${safeHistoryUrl}`,
    '',
    `You receive this reminder every ${intervalDays} days for unfinished books. You can turn reminders off anytime in Settings.`,
  ];

  await transporter.sendMail({
    from: `OpenPages <${sender}>`,
    to: options.to,
    replyTo: supportEmail,
    subject,
    text: textLines.join('\n'),
    html,
  });
}

export async function sendDownloadLimitLiftedEmail(options: {
  to: string;
  name?: string;
  availableDownloads: number;
  weeklyLimit: number;
  appUrl: string;
}): Promise<void> {
  const transporter = getTransporter();
  const sender = readServerEnv('SMTP_USER');
  const supportEmail = getSupportEmailAddress();

  const firstName = (options.name || options.to.split('@')[0] || 'Reader')
    .trim()
    .split(/\s+/)[0];

  const available = Math.max(1, options.availableDownloads);
  const weeklyLimit = Math.max(available, options.weeklyLimit);
  const safeFirstName = escapeHtml(firstName);
  const safeSupportEmail = escapeHtml(supportEmail);
  const safeAppUrl = sanitizeHttpUrl(options.appUrl);
  const safeAppUrlAttr = escapeHtml(safeAppUrl);

  const subject = 'Your OpenPages weekly download limit has lifted';
  const slotCopy =
    available === 1
      ? `1 free weekly EPUB download slot is now open (${available} of ${weeklyLimit} available).`
      : `${available} of ${weeklyLimit} free weekly EPUB download slots are now available.`;

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F4F1EC;color:#141414;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F4F1EC;padding:40px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #E2DCD3;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:26px 32px 20px;border-bottom:1px solid #EFECE6;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="font-size:23px;font-weight:800;letter-spacing:-0.04em;color:#141414;line-height:1;">
                      OpenPages<span style="color:#00A9B5;">.</span>
                    </td>
                    <td align="right" style="font-size:12px;font-weight:600;color:#6E685F;">
                      Download Limit Lifted
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td style="padding:30px 32px 28px;">
                <h1 style="margin:0 0 12px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.25;font-weight:700;color:#141414;">
                  Your weekly downloads are ready again
                </h1>
                <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:#3C3934;">
                  Hi ${safeFirstName},<br /><br />
                  Your rolling 7-day Free plan download limit has lifted. ${escapeHtml(slotCopy)}
                </p>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 26px;background-color:#FAF8F5;border:1px solid #E2DCD3;border-radius:10px;">
                  <tr>
                    <td style="padding:16px 20px;">
                      <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#008C96;">
                        Available Now
                      </div>
                      <div style="margin-top:4px;font-size:18px;font-weight:700;color:#141414;">
                        ${available} of ${weeklyLimit} weekly EPUB downloads
                      </div>
                      <div style="margin-top:4px;font-size:13px;color:#555049;">
                        Save offline editions directly to your library, or upgrade to OpenPages Pro anytime for unlimited downloads.
                      </div>
                    </td>
                  </tr>
                </table>

                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 18px;">
                  <tr>
                    <td align="center">
                      <a
                        href="${safeAppUrlAttr}"
                        target="_blank"
                        rel="noopener noreferrer"
                        style="display:inline-block;padding:13px 26px;background-color:#141414;color:#F5F2EE;font-size:14px;font-weight:700;text-decoration:none;border-radius:10px;letter-spacing:-0.01em;"
                      >
                        Browse OpenPages Library &rarr;
                      </a>
                    </td>
                  </tr>
                </table>

                <p style="margin:0;font-size:12.5px;line-height:1.55;color:#6E685F;text-align:center;">
                  Or open this link directly:<br />
                  <a href="${safeAppUrlAttr}" style="color:#008C96;text-decoration:underline;word-break:break-all;">
                    ${safeAppUrlAttr}
                  </a>
                </p>
              </td>
            </tr>

            <tr>
              <td style="padding:20px 32px 26px;background-color:#FAF8F5;border-top:1px solid #EFECE6;">
                <p style="margin:0;font-size:12px;color:#8A8379;">
                  Questions? Contact us at
                  <a href="mailto:${safeSupportEmail}" style="color:#008C96;font-weight:600;text-decoration:underline;">
                    ${safeSupportEmail}
                  </a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    'OpenPages — Your weekly downloads are ready again',
    '',
    `Hi ${firstName},`,
    '',
    `Your rolling 7-day Free plan download limit has lifted. ${slotCopy}`,
    '',
    `Browse OpenPages Library: ${safeAppUrl}`,
    '',
    `Need help? Contact ${supportEmail}`,
  ].join('\n');

  await transporter.sendMail({
    from: `OpenPages <${sender}>`,
    to: options.to,
    replyTo: supportEmail,
    subject,
    text,
    html,
  });
}
