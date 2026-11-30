import nodemailer, { type Transporter } from 'nodemailer';

let cachedTransporter: Transporter | null = null;

function readEnv(key: string): string {
  const raw = process.env[key]?.trim() ?? '';
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    return raw.slice(1, -1).trim();
  }
  return raw;
}

export function getSupportEmailAddress(): string {
  return (
    readEnv('SUPPORT_EMAIL') ||
    readEnv('SMTP_USER') ||
    'openpagesnetwork.team@gmail.com'
  );
}

export function isSmtpConfigured(): boolean {
  return Boolean(readEnv('SMTP_USER') && readEnv('SMTP_APP_PASSWORD'));
}

function getTransporter(): Transporter {
  if (cachedTransporter) return cachedTransporter;

  const user = readEnv('SMTP_USER');
  const pass = readEnv('SMTP_APP_PASSWORD');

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

export async function sendOtpEmail(options: {
  to: string;
  name?: string;
  code: string;
  purpose: 'signup' | 'login' | 'reset';
}): Promise<void> {
  const transporter = getTransporter();
  const sender = readEnv('SMTP_USER');
  const supportEmail = getSupportEmailAddress();

  const firstName = (options.name || options.to.split('@')[0] || 'Reader')
    .trim()
    .split(/\s+/)[0];

  const subject =
    options.purpose === 'signup'
      ? `${options.code} is your OpenPages verification code`
      : options.purpose === 'reset'
      ? `${options.code} — Reset your OpenPages password`
      : `${options.code} is your OpenPages sign-in code`;

  const headline =
    options.purpose === 'signup'
      ? 'Verify your new account'
      : options.purpose === 'reset'
      ? 'Reset your password'
      : 'Confirm your sign-in';

  const leadCopy =
    options.purpose === 'signup'
      ? 'Use the 6-digit verification code below to finish setting up your OpenPages reading library.'
      : options.purpose === 'reset'
      ? 'Enter the 6-digit verification code below to choose a new password for your OpenPages account.'
      : 'Enter the 6-digit verification code below to sign in to your OpenPages library.';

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

export async function sendSupportQuestionEmail(options: {
  fromName: string;
  fromEmail: string;
  subject: string;
  message: string;
}): Promise<void> {
  const transporter = getTransporter();
  const sender = readEnv('SMTP_USER');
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
