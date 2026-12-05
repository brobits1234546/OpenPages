import crypto from 'node:crypto';
import { readServerEnv } from './auth.ts';

export type ProBillingCycle = 'monthly' | 'yearly';

export const PRO_MONTHLY_PRICE_USD = 1;
export const PRO_MONTHLY_PRICE_ETB = 130;
export const PRO_MONTHLY_DURATION_DAYS = 30;

export const PRO_YEARLY_DISCOUNT_PCT = 20;
export const PRO_YEARLY_PRICE_USD = 9.6; // $12 * 0.8 (20% off)
export const PRO_YEARLY_PRICE_ETB = 1248; // 1560 ETB * 0.8 (20% off)
export const PRO_YEARLY_DURATION_DAYS = 365;

// Backwards-compatible monthly aliases
export const PRO_PLAN_PRICE_USD = PRO_MONTHLY_PRICE_USD;
export const PRO_PLAN_PRICE_ETB = PRO_MONTHLY_PRICE_ETB;
export const PRO_PLAN_DURATION_DAYS = PRO_MONTHLY_DURATION_DAYS;

const ALLOWED_CHAPA_HOSTS = new Set([
  'checkout.chapa.co',
  'checkout.chapa.global',
  'chapa.co',
  'chapa.global',
  'api.chapa.co',
  'api.chapa.global',
]);

export type SupportedChapaCurrency = 'ETB' | 'USD';

export interface ChapaConfigStatus {
  configured: boolean;
  mode: 'test' | 'live' | 'unconfigured';
  apiVersion: 'v2' | 'v1';
  hasPublicKey: boolean;
  hasEncryptionKey: boolean;
}

export interface ChapaInitializeResult {
  merchantReference: string;
  chapaReference?: string;
  checkoutUrl: string;
  amount: number;
  currency: SupportedChapaCurrency;
  billingCycle: ProBillingCycle;
  durationDays: number;
  mode: 'test' | 'live';
}

export interface ChapaVerifyResult {
  verified: boolean;
  status: 'success' | 'pending' | 'failed';
  chapaReference?: string;
  merchantReference?: string;
  amount?: number;
  currency?: string;
  message?: string;
}

function getChapaSecretKey(): string {
  return (
    readServerEnv('CHAPA_PRIVATE_KEY') ||
    readServerEnv('CHAPA_SECRET_KEY') ||
    ''
  );
}

function getChapaPublicKey(): string {
  return readServerEnv('CHAPA_PUBLIC_KEY');
}

function getChapaEncryptionKey(): string {
  return readServerEnv('CHAPA_ENCRYPTION_KEY');
}

export function getChapaConfigStatus(): ChapaConfigStatus {
  const secret = getChapaSecretKey();
  const hasPublicKey = Boolean(getChapaPublicKey());
  const hasEncryptionKey = Boolean(getChapaEncryptionKey());

  if (!secret) {
    return {
      configured: false,
      mode: 'unconfigured',
      apiVersion: 'v2',
      hasPublicKey,
      hasEncryptionKey,
    };
  }

  const isV1 = secret.startsWith('CHASECK');
  const isTest =
    secret.includes('_TEST') ||
    secret.includes('TEST_') ||
    secret.includes('TEST-');

  return {
    configured: true,
    mode: isTest ? 'test' : 'live',
    apiVersion: isV1 ? 'v1' : 'v2',
    hasPublicKey,
    hasEncryptionKey,
  };
}

export function getPlanAmountForCurrency(
  currency: SupportedChapaCurrency,
  billingCycle: ProBillingCycle = 'monthly'
): number {
  if (billingCycle === 'yearly') {
    return currency === 'USD' ? PRO_YEARLY_PRICE_USD : PRO_YEARLY_PRICE_ETB;
  }
  return currency === 'USD' ? PRO_MONTHLY_PRICE_USD : PRO_MONTHLY_PRICE_ETB;
}

export function getPlanDurationDays(billingCycle: ProBillingCycle = 'monthly'): number {
  return billingCycle === 'yearly' ? PRO_YEARLY_DURATION_DAYS : PRO_MONTHLY_DURATION_DAYS;
}

/** Generate a Chapa-compatible unique merchant reference (<= 20 chars for v2 compliance) */
export function generateMerchantReference(): string {
  const randomHex = crypto.randomBytes(7).toString('hex').toUpperCase();
  return `OP-${randomHex}`; // 17 chars (<= 20 char Chapa v2 limit)
}

function splitCustomerName(fullName: string): { firstName: string; lastName: string } {
  const cleaned = fullName.replace(/[^a-zA-Z0-9\s'-]/g, ' ').replace(/\s+/g, ' ').trim();
  const parts = cleaned.split(' ').filter(Boolean);
  const firstName = (parts[0] || 'OpenPages').slice(0, 40);
  const lastName = (parts.slice(1).join(' ') || 'Reader').slice(0, 40);
  return { firstName, lastName };
}

function validateCheckoutUrl(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const isAllowed =
      ALLOWED_CHAPA_HOSTS.has(host) ||
      host.endsWith('.chapa.co') ||
      host.endsWith('.chapa.global');
    if (!isAllowed) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function verifyChapaWebhookSignature(
  rawBody: string,
  signatureHeader?: string
): boolean {
  const encKey = getChapaEncryptionKey();
  const secretKey = getChapaSecretKey();
  if (!signatureHeader) return false;

  const candidates = [encKey, secretKey].filter(Boolean);
  for (const key of candidates) {
    const expected = crypto
      .createHmac('sha256', key)
      .update(rawBody)
      .digest('hex');
    const provided = signatureHeader.trim();
    if (
      expected.length === provided.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided))
    ) {
      return true;
    }
  }
  return false;
}

async function callChapaHostedV2(params: {
  secretKey: string;
  amount: number;
  currency: SupportedChapaCurrency;
  billingCycle: ProBillingCycle;
  merchantReference: string;
  email: string;
  firstName: string;
  lastName: string;
  returnUrl: string;
  callbackUrl: string;
}): Promise<{ checkoutUrl: string; chapaReference?: string }> {
  const planTitle =
    params.billingCycle === 'yearly' ? 'OpenPages Pro (Yearly)' : 'OpenPages Pro';
  const planDesc =
    params.billingCycle === 'yearly'
      ? 'Yearly subscription (20% off, 365 days) — Audiobooks, unlimited downloads & languages'
      : 'Monthly subscription (30 days) — Audiobooks, unlimited downloads & languages';

  const res = await fetch('https://api.chapa.global/v2/payments/hosted', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.secretKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      amount: params.amount,
      currency: params.currency,
      merchant_reference: params.merchantReference,
      customer: {
        first_name: params.firstName,
        last_name: params.lastName,
        email: params.email,
      },
      return_url: params.returnUrl,
      callback_url: params.callbackUrl,
      customization: {
        title: planTitle,
        description: planDesc,
      },
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: {
      checkout_url?: string;
      chapa_reference?: string;
      reference?: string;
    };
  };

  if (!res.ok) {
    const errText =
      typeof payload.message === 'string' && payload.message.trim()
        ? payload.message.trim()
        : `Chapa rejected payment initialization (${res.status}).`;
    throw new Error(errText);
  }

  const checkoutUrl = validateCheckoutUrl(payload.data?.checkout_url);
  if (!checkoutUrl) {
    throw new Error('Chapa did not return a valid checkout URL.');
  }

  return {
    checkoutUrl,
    chapaReference: payload.data?.chapa_reference || payload.data?.reference,
  };
}

async function callChapaHostedV1(params: {
  secretKey: string;
  amount: number;
  currency: SupportedChapaCurrency;
  billingCycle: ProBillingCycle;
  merchantReference: string;
  email: string;
  firstName: string;
  lastName: string;
  returnUrl: string;
  callbackUrl: string;
}): Promise<{ checkoutUrl: string; chapaReference?: string }> {
  const planTitle =
    params.billingCycle === 'yearly' ? 'OpenPages Pro (Yearly)' : 'OpenPages Pro';
  const planDesc =
    params.billingCycle === 'yearly'
      ? 'OpenPages Pro Yearly Subscription (20% Off · 365 Days)'
      : 'OpenPages Pro Monthly Subscription (30 Days)';

  const res = await fetch('https://api.chapa.co/v1/transaction/initialize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.secretKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      amount: String(params.amount),
      currency: params.currency,
      email: params.email,
      first_name: params.firstName,
      last_name: params.lastName,
      tx_ref: params.merchantReference,
      callback_url: params.callbackUrl,
      return_url: params.returnUrl,
      'customization[title]': planTitle,
      'customization[description]': planDesc,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    status?: string;
    message?: string | Record<string, unknown>;
    data?: {
      checkout_url?: string;
    };
  };

  if (!res.ok || String(payload.status).toLowerCase() !== 'success') {
    const msg =
      typeof payload.message === 'string'
        ? payload.message
        : `Chapa payment initialization failed (${res.status}).`;
    throw new Error(msg);
  }

  const checkoutUrl = validateCheckoutUrl(payload.data?.checkout_url);
  if (!checkoutUrl) {
    throw new Error('Chapa did not return a valid checkout URL.');
  }

  return { checkoutUrl };
}

export async function initializeChapaCheckout(input: {
  email: string;
  fullName: string;
  origin: string;
  currency: SupportedChapaCurrency;
  billingCycle?: ProBillingCycle;
}): Promise<ChapaInitializeResult> {
  const config = getChapaConfigStatus();
  const secretKey = getChapaSecretKey();
  if (!config.configured || !secretKey) {
    throw new Error(
      'Chapa payment keys are not configured on the server yet. Add CHAPA_PRIVATE_KEY, CHAPA_PUBLIC_KEY, and CHAPA_ENCRYPTION_KEY in Settings -> Secrets.'
    );
  }

  const billingCycle: ProBillingCycle =
    input.billingCycle === 'yearly' ? 'yearly' : 'monthly';
  const merchantReference = generateMerchantReference();
  const amount = getPlanAmountForCurrency(input.currency, billingCycle);
  const durationDays = getPlanDurationDays(billingCycle);
  const { firstName, lastName } = splitCustomerName(input.fullName);
  const safeOrigin = input.origin.replace(/\/+$/, '');
  const returnUrl = `${safeOrigin}/?chapa_ref=${encodeURIComponent(merchantReference)}`;
  const callbackUrl = `${safeOrigin}/api/billing/chapa/callback`;

  const reqPayload = {
    secretKey,
    amount,
    currency: input.currency,
    billingCycle,
    merchantReference,
    email: input.email,
    firstName,
    lastName,
    returnUrl,
    callbackUrl,
  };

  const result =
    config.apiVersion === 'v1'
      ? await callChapaHostedV1(reqPayload)
      : await callChapaHostedV2(reqPayload);

  return {
    merchantReference,
    chapaReference: result.chapaReference,
    checkoutUrl: result.checkoutUrl,
    amount,
    currency: input.currency,
    billingCycle,
    durationDays,
    mode: config.mode === 'live' ? 'live' : 'test',
  };
}

export async function verifyChapaTransaction(
  reference: string
): Promise<ChapaVerifyResult> {
  const config = getChapaConfigStatus();
  const secretKey = getChapaSecretKey();
  if (!config.configured || !secretKey) {
    return {
      verified: false,
      status: 'failed',
      message: 'Chapa credentials are not configured on the server.',
    };
  }

  const cleanRef = reference.trim();
  if (!/^[A-Za-z0-9._-]{4,64}$/.test(cleanRef)) {
    return {
      verified: false,
      status: 'failed',
      message: 'Invalid payment reference.',
    };
  }

  const verifyUrl =
    config.apiVersion === 'v1'
      ? `https://api.chapa.co/v1/transaction/verify/${encodeURIComponent(cleanRef)}`
      : `https://api.chapa.global/v2/payments/${encodeURIComponent(cleanRef)}/verify`;

  const res = await fetch(verifyUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      Accept: 'application/json',
    },
  });

  const payload = (await res.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    data?: {
      status?: string;
      chapa_reference?: string;
      merchant_reference?: string;
      tx_ref?: string;
      reference?: string;
      amount?: number | string;
      currency?: string;
    };
  };

  if (!res.ok) {
    return {
      verified: false,
      status: res.status === 404 ? 'pending' : 'failed',
      message:
        typeof payload.message === 'string'
          ? payload.message
          : 'Payment has not completed yet.',
    };
  }

  const txStatus = String(payload.data?.status ?? '').trim().toUpperCase();
  const parsedAmount =
    payload.data?.amount !== undefined ? Number(payload.data.amount) : undefined;
  const parsedCurrency =
    typeof payload.data?.currency === 'string'
      ? payload.data.currency.trim().toUpperCase()
      : undefined;

  if (txStatus === 'SUCCESS') {
    return {
      verified: true,
      status: 'success',
      chapaReference: payload.data?.chapa_reference || payload.data?.reference,
      merchantReference:
        payload.data?.merchant_reference || payload.data?.tx_ref || cleanRef,
      amount: Number.isFinite(parsedAmount) ? parsedAmount : undefined,
      currency: parsedCurrency,
      message: payload.message || 'Payment verified.',
    };
  }

  if (txStatus === 'PENDING' || txStatus === 'PROCESSING' || txStatus === 'INITIATED') {
    return {
      verified: false,
      status: 'pending',
      message: 'Payment is still pending on Chapa. Complete checkout and verify again.',
    };
  }

  return {
    verified: false,
    status: 'failed',
    message:
      typeof payload.message === 'string' && payload.message.trim()
        ? payload.message.trim()
        : 'Payment was not completed.',
  };
}
