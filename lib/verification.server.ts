import { randomInt } from 'node:crypto';
import { isEmailConfigured, sendTransactionalEmail } from './email.server';
import { normalizeNepaliMobile, resolveSmsConfig, sendSms } from './sms.server';
import { bumpStoreVersion, getStore, syncUserToSupabase } from './store.server';
import type { CustomerVerificationMode, UserAccount } from './types';

export type VerificationChannel = 'email' | 'phone';

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

interface PendingVerification {
  userId: string;
  channel: VerificationChannel;
  /** Address the code was sent to — a changed email/phone cannot reuse it. */
  destination: string;
  code: string;
  expiresAt: number;
  attempts: number;
  lastSentAt: number;
}

const globalForVerification = globalThis as typeof globalThis & {
  __reservemeVerificationCodes?: Map<string, PendingVerification>;
};

function codeStore(): Map<string, PendingVerification> {
  if (!globalForVerification.__reservemeVerificationCodes) {
    globalForVerification.__reservemeVerificationCodes = new Map();
  }
  return globalForVerification.__reservemeVerificationCodes;
}

function keyFor(userId: string, channel: VerificationChannel): string {
  return `${channel}:${userId}`;
}

/**
 * Booking gate for customers. The admin picks the policy:
 *   `either` → one verified contact (email or mobile) is enough;
 *   `both`   → the email and the mobile must both be verified.
 */
export function isCustomerVerified(user: UserAccount): boolean {
  const mode = getStore().settings.customerVerificationMode ?? 'both';
  if (mode === 'either') return user.emailVerified === true || user.phoneVerified === true;
  return user.emailVerified === true && user.phoneVerified === true;
}

export interface VerificationSummary {
  email: { value: string; verified: boolean };
  phone: { value: string; verified: boolean };
  bothVerified: boolean;
  /** True when the customer satisfies the admin's verification policy. */
  satisfied: boolean;
  mode: CustomerVerificationMode;
  emailDeliveryConfigured: boolean;
  smsConfigured: boolean;
  smsEnabled: boolean;
}

export function getVerificationSummary(user: UserAccount): VerificationSummary {
  const sms = resolveSmsConfig();
  const mode = getStore().settings.customerVerificationMode ?? 'both';
  const emailVerified = user.emailVerified === true;
  const phoneVerified = user.phoneVerified === true;
  return {
    email: { value: user.email, verified: emailVerified },
    phone: { value: user.phone, verified: phoneVerified },
    bothVerified: emailVerified && phoneVerified,
    satisfied: mode === 'either' ? emailVerified || phoneVerified : emailVerified && phoneVerified,
    mode,
    emailDeliveryConfigured: isEmailConfigured(),
    smsConfigured: sms.configured && sms.settings.otpEnabled,
    smsEnabled: sms.settings.enabled,
  };
}

/** Human-readable requirement for the current admin policy. */
export function verificationRequirementMessage(): string {
  const mode = getStore().settings.customerVerificationMode ?? 'both';
  return mode === 'either'
    ? 'Verify your email address or your mobile number before booking a service.'
    : 'Verify both your email address and your mobile number before booking a service.';
}

export function clearVerificationCode(userId: string, channel: VerificationChannel): void {
  codeStore().delete(keyFor(userId, channel));
}

export interface SendVerificationResult {
  ok: boolean;
  message: string;
  retryAfterSeconds?: number;
}

/** Creates and delivers a fresh one-time code for the given channel. */
export async function sendVerificationCode(
  user: UserAccount,
  channel: VerificationChannel
): Promise<SendVerificationResult> {
  const pending = codeStore();
  const key = keyFor(user.id, channel);
  const now = Date.now();

  for (const [entryKey, entry] of pending) {
    if (entry.expiresAt < now) pending.delete(entryKey);
  }

  const existing = pending.get(key);
  if (existing && now - existing.lastSentAt < RESEND_COOLDOWN_MS) {
    const retryAfterSeconds = Math.ceil((RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
    return {
      ok: false,
      message: `Please wait ${retryAfterSeconds}s before requesting another code.`,
      retryAfterSeconds,
    };
  }

  const code = String(randomInt(100000, 1000000));

  if (channel === 'email') {
    const email = user.email.trim().toLowerCase();
    if (!email) {
      return { ok: false, message: 'Add an email address to your profile first.' };
    }
    if (!isEmailConfigured()) {
      return {
        ok: false,
        message: 'Email delivery is not configured. Ask the administrator to set up SMTP.',
      };
    }

    const sent = await sendTransactionalEmail({
      to: email,
      recipientName: user.name,
      subject: 'Your ReserveMe email verification code',
      template: 'email_verification',
      text: `Hi ${user.name},\n\nYour ReserveMe email verification code is ${code}. It expires in 10 minutes.\n\nIf you did not request this code, ignore this email.`,
    });
    if (sent.deliveryStatus !== 'sent') {
      return { ok: false, message: 'The verification email could not be delivered. Try again shortly.' };
    }

    pending.set(key, {
      userId: user.id,
      channel,
      destination: email,
      code,
      expiresAt: now + CODE_TTL_MS,
      attempts: 0,
      lastSentAt: now,
    });

    return { ok: true, message: `Verification code sent to ${email}.` };
  }

  const sms = resolveSmsConfig();
  if (!sms.settings.enabled) {
    return {
      ok: false,
      message: 'SMS is disabled. An administrator must enable it in Admin Console → Settings → SMS & OTP.',
    };
  }
  if (!sms.settings.otpEnabled) {
    return {
      ok: false,
      message: 'Mobile OTP delivery is turned off in the Admin Console SMS settings.',
    };
  }
  if (!sms.configured) {
    return {
      ok: false,
      message: 'SMS is not configured. Ask the administrator to add the Aakash SMS auth token.',
    };
  }

  const phone = normalizeNepaliMobile(user.phone);
  if (!phone) {
    return {
      ok: false,
      message: 'Add a valid 10-digit Nepali mobile number to your profile before verifying.',
    };
  }

  const sent = await sendSms({
    to: phone,
    text: `ReserveMe verification code: ${code}. It expires in 10 minutes. Never share this code.`,
  });
  if (!sent.ok) {
    return { ok: false, message: sent.message };
  }

  pending.set(key, {
    userId: user.id,
    channel,
    destination: phone,
    code,
    expiresAt: now + CODE_TTL_MS,
    attempts: 0,
    lastSentAt: now,
  });

  return { ok: true, message: `Verification code sent by SMS to ${phone}.` };
}

export interface VerifyCodeResult {
  ok: boolean;
  error?: string;
  user?: UserAccount;
}

/** Checks a submitted code and, on success, flags the email or phone as verified. */
export function verifyVerificationCode(
  user: UserAccount,
  channel: VerificationChannel,
  submittedCode: string
): VerifyCodeResult {
  const pending = codeStore();
  const key = keyFor(user.id, channel);
  const entry = pending.get(key);

  if (!entry) {
    return { ok: false, error: 'Request a verification code first.' };
  }
  if (entry.expiresAt < Date.now()) {
    pending.delete(key);
    return { ok: false, error: 'This code expired. Request a new one.' };
  }
  if (entry.attempts >= MAX_ATTEMPTS) {
    pending.delete(key);
    return { ok: false, error: 'Too many incorrect attempts. Request a new code.' };
  }

  const destination =
    channel === 'email'
      ? user.email.trim().toLowerCase()
      : normalizeNepaliMobile(user.phone) ?? user.phone.trim();
  if (entry.destination !== destination) {
    pending.delete(key);
    return { ok: false, error: 'Your contact details changed. Request a new code.' };
  }

  if (submittedCode.trim() !== entry.code) {
    entry.attempts += 1;
    return { ok: false, error: 'That code is incorrect. Check and try again.' };
  }

  pending.delete(key);
  const now = new Date().toISOString();
  if (channel === 'email') {
    user.emailVerified = true;
    user.emailVerifiedAt = now;
  } else {
    user.phoneVerified = true;
    user.phoneVerifiedAt = now;
  }
  bumpStoreVersion();
  void syncUserToSupabase(user);

  return { ok: true, user };
}

/** Resolves the signed-in customer for verification routes. */
export function findUserForVerification(userId: string | null | undefined): UserAccount | null {
  if (!userId) return null;
  return getStore().users.find((candidate) => candidate.id === userId) ?? null;
}
