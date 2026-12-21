import { NextResponse } from 'next/server';
import { sendTransactionalEmail } from '@/lib/email.server';
import { requestClientIp, verifyTurnstileToken } from '@/lib/turnstile.server';

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      name?: string;
      email?: string;
      phone?: string;
      subject?: string;
      message?: string;
      turnstileToken?: string;
    };

    const name = (body.name ?? '').trim();
    const email = (body.email ?? '').trim().toLowerCase();
    const subject = (body.subject ?? 'Contact Inquiry').trim();
    const message = (body.message ?? '').trim();

    if (!name || !email || !message) {
      return NextResponse.json(
        { error: 'Name, email, and message are required.' },
        { status: 400 }
      );
    }

    const turnstile = await verifyTurnstileToken(
      body.turnstileToken,
      requestClientIp(request)
    );
    if (!turnstile.ok) {
      return NextResponse.json(
        { error: turnstile.error || 'Human verification failed. Please try again.' },
        { status: 400 }
      );
    }

    await sendTransactionalEmail({
      to: 'Support@reserveme.org',
      recipientName: 'ReserveMe Support Team',
      subject: `[Contact Inquiry] ${subject} from ${name}`,
      template: 'system_test',
      text: `New Contact Form Submission:\n\nName: ${name}\nEmail: ${email}\nPhone: ${body.phone || 'N/A'}\nSubject: ${subject}\n\nMessage:\n${message}`,
    });

    return NextResponse.json({ success: true, message: 'Message sent successfully.' });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unable to send message.' },
      { status: 500 }
    );
  }
}
