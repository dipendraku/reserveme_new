import { sendTransactionalEmail } from './email.server';
import { appendWhatsappLog, bumpStoreVersion, getStore } from './store.server';
import { sendSms } from './sms.server';
import {
  ensureAllMonthlyCommissionCharges,
  getCommissionTotals,
  getProviderCommissionCharges,
} from './store.server';
import { getSupabaseAdmin } from './supabase.server';
import {
  resolveWhatsappConfig,
  sendWhatsappTemplate,
  sendWhatsappText,
  type WhatsappCategory,
} from './whatsapp.server';
import type { BookingRecord, ProfessionalProfile, WhatsappLogRecord } from './types';

export interface SendWhatsappInput {
  toPhone: string;
  recipientName?: string;
  message: string;
  category?: WhatsappCategory;
}

function logWhatsapp(
  record: Omit<WhatsappLogRecord, 'id' | 'createdAt'>,
  error?: string
): WhatsappLogRecord {
  const full: WhatsappLogRecord = {
    ...record,
    deliveryError: error,
    id: `wa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  appendWhatsappLog(full);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    void supabase
      .from('whatsapp_logs')
      .insert({
        id: full.id,
        recipient_phone: full.recipientPhone,
        recipient_name: full.recipientName,
        message: full.message,
        provider: full.provider,
        delivery_status: full.deliveryStatus,
        created_at: full.createdAt,
      })
      .then(() => undefined, () => undefined);
  }

  return full;
}

/**
 * Emails every provider with outstanding (due or pending-confirmation)
 * commission. Used by the admin "Send reminders" action and by the daily
 * `/api/cron/commission-reminders` scheduler endpoint.
 */
export async function sendCommissionReminders(): Promise<{
  sent: number;
  skipped: number;
  providers: Array<{ providerId: string; businessName: string; dueCents: number }>;
}> {
  const store = getStore();
  ensureAllMonthlyCommissionCharges();

  let sent = 0;
  let skipped = 0;
  const providers: Array<{ providerId: string; businessName: string; dueCents: number }> = [];

  for (const provider of store.professionals) {
    const charges = getProviderCommissionCharges(provider.id);
    const totals = getCommissionTotals(charges);
    const outstandingCents = totals.dueCents + totals.pendingCents;
    if (outstandingCents <= 0) continue;

    providers.push({
      providerId: provider.id,
      businessName: provider.businessName,
      dueCents: outstandingCents,
    });

    if (!provider.email || !store.settings.emailRemindersEnabled) {
      skipped += 1;
      continue;
    }

    const listing = charges
      .filter((charge) => charge.status !== 'settled')
      .slice(0, 8)
      .map(
        (charge) =>
          `• ${charge.description} — ${(charge.amountCents / 100).toFixed(2)} ${charge.currency} (${charge.status.replace('_', ' ')})`
      )
      .join('\n');

    await sendTransactionalEmail({
      to: provider.email,
      recipientName: provider.name,
      subject: `ReserveMe commission due: ${(outstandingCents / 100).toFixed(2)} ${provider.currency || 'USD'}`,
      template: 'booking_updated',
      text: `Hi ${provider.name},\n\nYour ReserveMe platform commission balance is outstanding.\n\nOutstanding total: ${(outstandingCents / 100).toFixed(2)} ${provider.currency || 'USD'}\n${listing}\n\nPlease settle from Professional Cockpit → Commission & Settlement, or contact support@reserveme.org.\n\n— ReserveMe Billing`,
    });
    sent += 1;
  }

  return { sent, skipped, providers };
}

export async function sendWhatsappNotification(
  input: SendWhatsappInput
): Promise<WhatsappLogRecord> {
  const store = getStore();
  // Keep the legacy banner switch and the new console object in sync.
  const enabled = store.settings.whatsapp?.enabled ?? store.settings.whatsappEnabled;
  const category = input.category ?? 'order';

  if (!enabled) {
    return logWhatsapp({
      recipientPhone: input.toPhone || 'N/A',
      recipientName: input.recipientName || 'Customer',
      message: input.message,
      provider: 'whatsapp_outbox',
      deliveryStatus: 'queued_preview',
      category,
    });
  }

  const result = await sendWhatsappText({
    toPhone: input.toPhone,
    recipientName: input.recipientName,
    message: input.message,
    category,
  });

  return logWhatsapp(
    {
      recipientPhone: input.toPhone || 'N/A',
      recipientName: input.recipientName || 'Customer',
      message: input.message,
      provider: result.provider,
      deliveryStatus: result.ok
        ? 'sent'
        : result.status === 'skipped' || result.status === 'not_configured'
          ? 'queued_preview'
          : 'failed',
      category,
    },
    result.ok ? undefined : result.error ?? result.message
  );
}

/**
 * Average wait-time update for an existing booking — sent when the queue moves
 * (check-in, POS checkout, reorder) so the customer knows how long is left.
 */
export async function notifyWaitTimeUpdate(
  provider: ProfessionalProfile,
  booking: BookingRecord
): Promise<boolean> {
  const { settings } = resolveWhatsappConfig();
  if (!settings.enabled || !settings.queueAlertsEnabled || !settings.notificationsEnabled) {
    return false;
  }
  if (!booking.customerPhone) return false;

  const wait = Math.max(5, booking.queueMinutes || provider.averageWaitMinutes || 10);
  const record = await sendWhatsappNotification({
    toPhone: booking.customerPhone,
    recipientName: booking.customerName,
    category: 'queue',
    message:
      `ReserveMe Wait Update: Hi ${booking.customerName}, ${provider.businessName} currently has an ` +
      `average wait of ~${provider.averageWaitMinutes || wait} min. Your position is #${booking.queueOrder} ` +
      `with an estimated ~${wait} min until ${booking.serviceName}.`,
  });
  return record.deliveryStatus === 'sent';
}

export interface WhatsappBroadcastResult {
  requested: number;
  sent: number;
  skipped: number;
  failures: number;
}

/**
 * Marketing broadcast over WhatsApp. Meta requires a pre-approved template for
 * business-initiated messages, so the template name + language come from the
 * admin console; `{{1}}` receives the recipient name and `{{2}}` the message.
 */
export async function broadcastWhatsappMarketing(input: {
  subject: string;
  message: string;
  audience: 'customers' | 'professionals' | 'all';
}): Promise<WhatsappBroadcastResult> {
  const store = getStore();
  const { settings, configured } = resolveWhatsappConfig();
  const result: WhatsappBroadcastResult = { requested: 0, sent: 0, skipped: 0, failures: 0 };

  if (!configured || !settings.marketingEnabled) {
    // Still log the attempt so the console can explain why nothing was sent.
    logWhatsapp({
      recipientPhone: 'platform',
      recipientName: 'Marketing',
      message: `Marketing broadcast skipped: ${input.subject}`,
      provider: 'whatsapp_outbox',
      deliveryStatus: 'queued_preview',
      category: 'marketing',
    });
    return result;
  }

  const useTemplate = settings.provider === 'meta' && settings.marketingTemplateName.length > 0;

  for (const user of store.users) {
    if (user.suspended || !user.phone) continue;
    if (input.audience === 'customers' && user.role !== 'customer') continue;
    if (input.audience === 'professionals' && user.role !== 'professional') continue;
    result.requested += 1;

    const send = useTemplate
      ? await sendWhatsappTemplate({
          toPhone: user.phone,
          recipientName: user.name,
          templateName: settings.marketingTemplateName,
          languageCode: settings.marketingTemplateLang,
          parameters: [user.name, `${input.subject}\n\n${input.message}`],
          category: 'marketing',
        })
      : await sendWhatsappText({
          toPhone: user.phone,
          recipientName: user.name,
          category: 'marketing',
          message: `*${input.subject}*\n\n${input.message}`,
        });

    if (send.ok) {
      result.sent += 1;
    } else if (send.status === 'invalid_number' || send.status === 'skipped') {
      result.skipped += 1;
    } else {
      result.failures += 1;
    }

    logWhatsapp(
      {
        recipientPhone: user.phone,
        recipientName: user.name,
        message: `${input.subject} — ${input.message}`,
        provider: send.provider,
        deliveryStatus: send.ok ? 'sent' : send.status === 'failed' ? 'failed' : 'queued_preview',
        category: 'marketing',
      },
      send.ok ? undefined : send.error ?? send.message
    );
  }

  bumpStoreVersion();
  return result;
}

export async function notifyNextQueuedCustomer(
  provider: ProfessionalProfile,
  completedBookingId?: string
): Promise<{
  notifiedBooking: BookingRecord | null;
  queuePosition: number;
  estimatedWaitMinutes: number;
  emailSent: boolean;
  whatsappSent: boolean;
  smsSent: boolean;
}> {
  const store = getStore();

  const remainingQueue = store.bookings
    .filter(
      (b) =>
        b.providerId === provider.id &&
        b.id !== completedBookingId &&
        (b.status === 'checked_in' || b.status === 'confirmed' || b.status === 'pending')
    )
    .sort((a, b) => {
      const orderDiff = (a.queueOrder ?? 99) - (b.queueOrder ?? 99);
      if (orderDiff !== 0) return orderDiff;
      return `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`);
    });

  // Re-normalize queue order and wait times for all active remaining bookings
  const baseWait = Math.max(5, provider.averageWaitMinutes || 10);
  remainingQueue.forEach((bk, idx) => {
    bk.queueOrder = idx + 1;
    bk.queueMinutes = idx === 0 ? Math.min(5, baseWait) : idx * baseWait;
  });

  if (remainingQueue.length === 0) {
    bumpStoreVersion();
    return {
      notifiedBooking: null,
      queuePosition: 0,
      estimatedWaitMinutes: 0,
      emailSent: false,
      whatsappSent: false,
      smsSent: false,
    };
  }

  const nextBooking = remainingQueue[0];
  const estimatedWaitMinutes = Math.max(5, provider.averageWaitMinutes || nextBooking.queueMinutes || 10);
  nextBooking.queueMinutes = estimatedWaitMinutes;
  bumpStoreVersion();

  let emailSent = false;
  let whatsappSent = false;
  let smsSent = false;

  if (store.settings.autoNotifyNextQueue) {
    if (store.settings.emailRemindersEnabled && nextBooking.customerEmail) {
      await sendTransactionalEmail({
        to: nextBooking.customerEmail,
        recipientName: nextBooking.customerName,
        subject: `You're Next (#1 in Queue) — ${provider.businessName}`,
        template: 'queue_alert',
        text: `Hi ${nextBooking.customerName},\n\nGood news! You are now #${nextBooking.queueOrder} in the queue for ${nextBooking.serviceName} at ${provider.businessName}.\nEstimated average wait time: ~${estimatedWaitMinutes} minutes.\nLocation: ${provider.address}`,
      });
      emailSent = true;
    }

    if (store.settings.whatsappEnabled && nextBooking.customerPhone) {
      const alert = await sendWhatsappNotification({
        toPhone: nextBooking.customerPhone,
        recipientName: nextBooking.customerName,
        category: 'queue',
        message: `ReserveMe Queue Alert: Hi ${nextBooking.customerName}, you're next (#${nextBooking.queueOrder}) at ${provider.businessName} for ${nextBooking.serviceName}. Average wait time: ~${estimatedWaitMinutes} min.`,
      });
      whatsappSent = alert.deliveryStatus === 'sent';
    }

    if (
      store.settings.sms.enabled &&
      store.settings.sms.notificationsEnabled &&
      nextBooking.customerPhone
    ) {
      const result = await sendSms({
        to: nextBooking.customerPhone,
        text: `ReserveMe: you're next (#${nextBooking.queueOrder}) at ${provider.businessName} for ${nextBooking.serviceName}. ~${estimatedWaitMinutes} min wait.`,
      });
      smsSent = result.ok;
    }

    // Everyone still behind #1 gets the new average wait so nobody is guessing.
    for (const waiting of remainingQueue.slice(1)) {
      await notifyWaitTimeUpdate(provider, waiting);
    }
  }

  return {
    notifiedBooking: nextBooking,
    queuePosition: nextBooking.queueOrder,
    estimatedWaitMinutes,
    emailSent,
    whatsappSent,
    smsSent,
  };
}
