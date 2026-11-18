import { sendTransactionalEmail } from './email.server';
import { appendWhatsappLog, bumpStoreVersion, getStore } from './store.server';
import { sendSms } from './sms.server';
import {
  ensureAllMonthlyCommissionCharges,
  getCommissionTotals,
  getProviderCommissionCharges,
} from './store.server';
import { getSupabaseAdmin } from './supabase.server';
import type { BookingRecord, ProfessionalProfile, WhatsappLogRecord } from './types';

export interface SendWhatsappInput {
  toPhone: string;
  recipientName?: string;
  message: string;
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
  const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL;
  const senderNumber = store.settings.whatsappSenderNumber || '+1 (415) 555-0100';

  let provider: WhatsappLogRecord['provider'] = 'whatsapp_outbox';
  let deliveryStatus: WhatsappLogRecord['deliveryStatus'] = 'queued_preview';

  if (webhookUrl && store.settings.whatsappEnabled && input.toPhone) {
    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: senderNumber,
          to: input.toPhone,
          recipientName: input.recipientName || input.toPhone,
          message: input.message,
        }),
      });
      if (res.ok) {
        provider = 'whatsapp_webhook';
        deliveryStatus = 'sent';
      }
    } catch {
      provider = 'whatsapp_outbox';
      deliveryStatus = 'queued_preview';
    }
  }

  const record: WhatsappLogRecord = {
    id: `wa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    recipientPhone: input.toPhone || 'N/A',
    recipientName: input.recipientName || 'Customer',
    message: input.message,
    provider,
    deliveryStatus,
    createdAt: new Date().toISOString(),
  };

  appendWhatsappLog(record);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    void supabase
      .from('whatsapp_logs')
      .insert({
        id: record.id,
        recipient_phone: record.recipientPhone,
        recipient_name: record.recipientName,
        message: record.message,
        provider: record.provider,
        delivery_status: record.deliveryStatus,
        created_at: record.createdAt,
      })
      .then(() => undefined, () => undefined);
  }

  return record;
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
      await sendWhatsappNotification({
        toPhone: nextBooking.customerPhone,
        recipientName: nextBooking.customerName,
        message: `ReserveMe Queue Alert: Hi ${nextBooking.customerName}, you're next (#${nextBooking.queueOrder}) at ${provider.businessName} for ${nextBooking.serviceName}. Average wait time: ~${estimatedWaitMinutes} min.`,
      });
      whatsappSent = true;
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
