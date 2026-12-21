'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Building2, Mail, MapPin, Phone, Send, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import { TurnstileWidget } from '@/components/turnstile-widget';

export default function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileActive, setTurnstileActive] = useState(false);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (turnstileActive && !turnstileToken) {
      setError('Please complete the Cloudflare "Verify you are human" check.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, subject, message, turnstileToken }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send message.');
      setSuccess(true);
      setName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
      setTurnstileToken('');
      setTurnstileResetKey((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit contact form.');
      setTurnstileToken('');
      setTurnstileResetKey((key) => key + 1);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#F8FAFC] py-12 lg:py-16">
      <div className="mx-auto max-w-7xl px-4 lg:px-6 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-sky-50 px-3.5 py-1.5 text-xs font-semibold text-[#0E63B0]">
            <BrandLogo size={18} />
            <span>ReserveMe Global Headquarters &amp; Support</span>
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#0A1628] sm:text-4xl">
            Get in Touch with Our Team
          </h1>
          <p className="text-sm text-slate-600">
            Have questions about booking specialists, enterprise professional onboarding, or platform support? Our team across Nepal and India is here for you 24/7.
          </p>
        </div>

        <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
          {/* Contact Form */}
          <div className="rounded-2xl border border-slate-200 bg-white p-7 sm:p-8 shadow-sm space-y-6">
            <div>
              <h2 className="text-lg font-semibold text-[#0A1628]">Send Us a Message</h2>
              <p className="text-xs text-slate-500">
                Fill out the form below and we will respond via email within 2 hours.
              </p>
            </div>

            {success && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
                Thank you! Your message has been sent successfully to Support@reserveme.org.
              </div>
            )}
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Your Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Maya Lin"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="maya@example.com"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Phone / WhatsApp</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+977-9802608547"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Subject</label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Professional Partnership Inquiry"
                    className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm focus:border-[#0E63B0] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600">Message</label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="How can we assist you with ReserveMe?"
                  className="mt-1 w-full rounded-lg border border-slate-200 p-3 text-sm focus:border-[#0E63B0] focus:outline-none"
                />
              </div>

              <TurnstileWidget
                onToken={setTurnstileToken}
                onActive={setTurnstileActive}
                resetKey={turnstileResetKey}
              />

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0A1628] text-sm font-semibold text-white hover:bg-[#0E63B0] disabled:opacity-60 transition-colors"
              >
                <Send className="size-4" />
                <span>{submitting ? 'Sending Message...' : 'Send Message to Support'}</span>
              </button>
            </form>
          </div>

          {/* Office Details & Contacts */}
          <div className="space-y-6">
            {/* Head Branch */}
            <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#0E63B0]">
                  <Building2 className="size-5" />
                </div>
                <div>
                  <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0E63B0]">
                    Head Branch
                  </span>
                  <h3 className="mt-1 font-display text-lg font-semibold text-[#0A1628]">
                    New Baneshwar, Kathmandu, Nepal
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    ReserveMe South Asia Operations Center, Civil Bank Building Lane, Kathmandu 44600.
                  </p>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
                <p className="flex items-center gap-2 font-mono">
                  <Phone className="size-4 text-[#0D9488]" />
                  <a href="tel:+9779802608547" className="hover:underline font-semibold text-[#0A1628]">
                    +977-9802608547
                  </a>
                </p>
                <p className="flex items-center gap-2 font-mono">
                  <Mail className="size-4 text-[#0E63B0]" />
                  <a href="mailto:Support@reserveme.org" className="hover:underline font-semibold text-[#0A1628]">
                    Support@reserveme.org
                  </a>
                </p>
              </div>
            </div>

            {/* Regional Office */}
            <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-[#0D9488]">
                  <MapPin className="size-5" />
                </div>
                <div>
                  <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0D9488]">
                    Regional Office
                  </span>
                  <h3 className="mt-1 font-display text-lg font-semibold text-[#0A1628]">
                    Gorakhpur, Uttar Pradesh, India
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    ReserveMe India Engineering &amp; Professional Support Hub, Golghar, Gorakhpur, UP 273001.
                  </p>
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
                <p className="flex items-center gap-2 font-mono">
                  <Phone className="size-4 text-[#0D9488]" />
                  <a href="tel:+919956198406" className="hover:underline font-semibold text-[#0A1628]">
                    +91-9956198406
                  </a>
                </p>
                <p className="flex items-center gap-2 font-mono">
                  <Mail className="size-4 text-[#0E63B0]" />
                  <a href="mailto:admin@reserveme.org" className="hover:underline font-semibold text-[#0A1628]">
                    admin@reserveme.org
                  </a>
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 flex items-start gap-3">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-[#0D9488]" />
              <div className="text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-[#0A1628]">Official ReserveMe Channels</p>
                <p>
                  All official correspondence originates from <code className="font-mono font-semibold text-[#0A1628]">@reserveme.org</code> emails or our verified phone lines.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
