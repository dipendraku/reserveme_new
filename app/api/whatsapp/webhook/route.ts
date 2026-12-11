import { NextResponse } from 'next/server';
import { appendWhatsappLog, bumpStoreVersion, getStore } from '@/lib/store.server';
import { verifyWebhookSubscription } from '@/lib/whatsapp.server';
import type { WhatsappLogRecord } from '@/lib/types';

export const dynamic = 'force-dynamic';

/**
 * WhatsApp callback URL — paste `${origin}/api/whatsapp/webhook` into
 * Meta → WhatsApp → Configuration → Callback URL (or into the bridge).
 *
 * GET  : subscription handshake (`hub.mode` / `hub.verify_token` / `hub.challenge`).
 * POST : delivery receipts, inbound messages and template status updates.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const result = verifyWebhookSubscription(
    searchParams.get('hub.mode'),
    searchParams.get('hub.verify_token'),
    searchParams.get('hub.challenge')
  );

  if (!result.ok) {
    return new NextResponse(result.reason ?? 'Verification failed.', { status: 403 });
  }
  // Meta expects the raw challenge echoed back with 200.
  return new NextResponse(result.challenge ?? '', {
    status: 200,
    headers: { 'Content-Type': 'text/plain' },
  });
}

interface MetaWebhookBody {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        messaging_product?: string;
        metadata?: { display_phone_number?: string; phone_number_id?: string };
        statuses?: Array<{
          id?: string;
          status?: string;
          recipient_id?: string;
          errors?: Array<{ title?: string; message?: string }>;
        }>;
        messages?: Array<{
          id?: string;
          from?: string;
          type?: string;
          text?: { body?: string };
          button?: { text?: string };
        }>;
        message_template_status_update?: { event?: string; message_template_name?: string };
      };
    }>;
  }>;
}

/** Records a webhook event in the WhatsApp log so the console shows delivery state. */
function recordEvent(record: Omit<WhatsappLogRecord, 'id' | 'createdAt'>): void {
  const store = getStore();
  if (!Array.isArray(store.whatsappLogs)) store.whatsappLogs = [];
  appendWhatsappLog({
    ...record,
    id: `wa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  });
  bumpStoreVersion();
}

export async function POST(request: Request) {
  // Always 200 quickly: Meta retries (and eventually disables) webhooks that error.
  let body: MetaWebhookBody = {};
  try {
    body = (await request.json()) as MetaWebhookBody;
  } catch {
    return NextResponse.json({ received: true });
  }

  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value) continue;

      for (const status of value.statuses ?? []) {
        if (!status.recipient_id) continue;
        recordEvent({
          recipientPhone: status.recipient_id,
          recipientName: status.recipient_id,
          message: `Delivery status: ${status.status ?? 'unknown'}`,
          provider: 'meta_cloud',
          deliveryStatus: status.status === 'failed' ? 'failed' : 'sent',
          category: 'system',
          deliveryError: status.errors?.[0]?.message,
        });
      }

      for (const message of value.messages ?? []) {
        if (!message.from) continue;
        const text = message.text?.body ?? message.button?.text ?? `[${message.type ?? 'message'}]`;
        recordEvent({
          recipientPhone: message.from,
          recipientName: message.from,
          message: `Inbound: ${text}`,
          provider: 'meta_cloud',
          deliveryStatus: 'sent',
          category: 'system',
        });
      }

      const templateUpdate = value.message_template_status_update;
      if (templateUpdate?.message_template_name) {
        recordEvent({
          recipientPhone: 'platform',
          recipientName: 'Meta',
          message: `Template “${templateUpdate.message_template_name}” ${templateUpdate.event ?? 'updated'}.`,
          provider: 'meta_cloud',
          deliveryStatus: 'sent',
          category: 'system',
        });
      }
    }
  }

  return NextResponse.json({ received: true });
}
