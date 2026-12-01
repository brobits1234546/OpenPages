import { WorkOS } from '@workos-inc/node';
import { readServerEnv } from './auth.ts';

function getWorkosConfig(): { apiKey: string; clientId: string } {
  return {
    apiKey: readServerEnv('WORKOS_API_KEY'),
    clientId: readServerEnv('WORKOS_CLIENT_ID'),
  };
}

export function isWorkosConfigured(): boolean {
  const { apiKey, clientId } = getWorkosConfig();
  return Boolean(apiKey && clientId);
}

export function hasWorkosApiKey(): boolean {
  return Boolean(readServerEnv('WORKOS_API_KEY'));
}

export function hasWorkosClientId(): boolean {
  return Boolean(readServerEnv('WORKOS_CLIENT_ID'));
}

function createWorkosClient(): { workos: WorkOS; clientId: string } {
  const { apiKey, clientId } = getWorkosConfig();
  if (!apiKey || !clientId) {
    throw new Error('WorkOS credentials are not configured.');
  }
  const workos = new WorkOS(apiKey, { clientId });
  return { workos, clientId };
}

function extractWorkosSessionId(accessToken?: string): string | null {
  if (!accessToken) return null;
  const parts = accessToken.split('.');
  if (parts.length < 2) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], 'base64url').toString('utf8')
    ) as { sid?: unknown };
    return typeof payload.sid === 'string' && payload.sid.trim()
      ? payload.sid.trim()
      : null;
  } catch {
    return null;
  }
}

export function buildWorkosAuthorizationUrl(options: {
  provider: 'Google' | 'Microsoft';
  redirectUri: string;
  state: string;
}): string {
  const { workos, clientId } = createWorkosClient();
  const workosProvider =
    options.provider === 'Google' ? 'GoogleOAuth' : 'MicrosoftOAuth';

  return workos.userManagement.getAuthorizationUrl({
    clientId,
    provider: workosProvider,
    redirectUri: options.redirectUri,
    state: options.state,
    prompt: 'select_account',
    providerQueryParams: {
      prompt: 'select_account',
    },
  });
}

export async function authenticateWorkosCallbackCode(options: {
  code: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{
  email: string;
  name: string;
  workosUserId: string;
  workosSessionId: string | null;
}> {
  const { workos, clientId } = createWorkosClient();
  const response = await workos.userManagement.authenticateWithCode({
    clientId,
    code: options.code,
    ipAddress: options.ipAddress || undefined,
    userAgent: options.userAgent || undefined,
  });

  const email = response.user.email.trim().toLowerCase();
  const fullName = [response.user.firstName, response.user.lastName]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(' ')
    .trim();
  const displayName = fullName || email.split('@')[0] || 'Reader';

  return {
    email,
    name: displayName.slice(0, 80),
    workosUserId: response.user.id,
    workosSessionId: extractWorkosSessionId(response.accessToken),
  };
}

export async function revokeWorkosSession(sessionId: string): Promise<void> {
  if (!sessionId || !isWorkosConfigured()) return;
  try {
    const { workos } = createWorkosClient();
    await workos.userManagement.revokeSession({ sessionId });
  } catch (err) {
    console.warn('[workos revokeSession]', err);
  }
}
