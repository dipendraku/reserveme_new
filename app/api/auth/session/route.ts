import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  bumpStoreVersion,
  getDefaultUserForRole,
  getStore,
  resolveSessionUser,
} from '@/lib/store.server';
import type { UserRole } from '@/lib/types';

const VALID_ROLES = new Set<UserRole>(['customer', 'professional', 'admin']);

export async function GET() {
  const cookieStore = await cookies();
  const uid = cookieStore.get('reserveme_uid')?.value ?? null;
  const roleCookie = cookieStore.get('reserveme_role')?.value as UserRole | undefined;
  const role = roleCookie && VALID_ROLES.has(roleCookie) ? roleCookie : 'customer';

  const user = resolveSessionUser(uid, role);
  const store = getStore();
  const linkedPro = store.professionals.find((p) => p.userId === user.id) ?? null;

  return NextResponse.json(
    {
      user,
      providerId: linkedPro?.id ?? null,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    action?: 'switch_role' | 'login' | 'signup';
    role?: UserRole;
    email?: string;
    name?: string;
    businessName?: string;
    phone?: string;
    city?: string;
    address?: string;
  };

  const store = getStore();
  const cookieStore = await cookies();

  if (body.action === 'switch_role') {
    const targetRole = body.role && VALID_ROLES.has(body.role) ? body.role : 'customer';
    const user = getDefaultUserForRole(targetRole);
    const res = NextResponse.json({ user, switched: true });
    res.cookies.set('reserveme_uid', user.id, { path: '/', maxAge: 60 * 60 * 24 * 30, sameSite: 'lax' });
    res.cookies.set('reserveme_role', user.role, { path: '/', maxAge: 60 * 60 * 24 * 30, sameSite: 'lax' });
    return res;
  }

  if (body.action === 'login') {
    const email = (body.email ?? '').trim().toLowerCase();
    const existing = store.users.find((u) => u.email.toLowerCase() === email);
    const fallbackRole = body.role && VALID_ROLES.has(body.role) ? body.role : 'customer';
    const user = existing ?? getDefaultUserForRole(fallbackRole);
    if (user.suspended) {
      return NextResponse.json({ error: 'This account is currently suspended.' }, { status: 403 });
    }
    const res = NextResponse.json({ user });
    res.cookies.set('reserveme_uid', user.id, { path: '/', maxAge: 60 * 60 * 24 * 30, sameSite: 'lax' });
    res.cookies.set('reserveme_role', user.role, { path: '/', maxAge: 60 * 60 * 24 * 30, sameSite: 'lax' });
    return res;
  }

  if (body.action === 'signup') {
    const email = (body.email ?? '').trim().toLowerCase();
    const name = (body.name ?? '').trim();
    const role: UserRole = body.role === 'professional' ? 'professional' : 'customer';
    if (!email || !name) {
      return NextResponse.json({ error: 'Please enter your name and email address.' }, { status: 400 });
    }
    const existing = store.users.find((u) => u.email.toLowerCase() === email);
    if (existing) {
      return NextResponse.json({ error: 'An account with this email already exists.' }, { status: 409 });
    }

    const userId = `user-${Date.now().toString(36)}`;
    const newUser = {
      id: userId,
      name,
      email,
      phone: body.phone?.trim() || '+1 (415) 555-0199',
      role,
      avatarUrl: role === 'professional' ? '/images/pro_avatar_elena.jpg' : '/images/pro_avatar_sophia.jpg',
      address: body.address?.trim() || '500 Market St',
      city: body.city?.trim() || 'San Francisco, CA',
      suspended: false,
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
    };
    store.users.push(newUser);

    if (role === 'professional') {
      const proId = `pro-${Date.now().toString(36)}`;
      store.professionals.push({
        id: proId,
        userId,
        name,
        businessName: body.businessName?.trim() || `${name} Studio`,
        tagline: 'Verified specialist accepting online bookings',
        category: store.settings.categories[0] ?? 'Beauty & Grooming',
        description: 'Newly onboarded specialist studio ready for appointments.',
        avatarUrl: '/images/pro_avatar_elena.jpg',
        coverUrl: '/images/hero_reserve_studio.jpg',
        phone: newUser.phone,
        email,
        website: '',
        address: `${newUser.address}, ${newUser.city}`,
        city: 'San Francisco',
        neighborhood: 'Downtown',
        latitude: 37.7897 + (Math.random() - 0.5) * 0.02,
        longitude: -122.4014 + (Math.random() - 0.5) * 0.02,
        verified: store.settings.autoApproveProviders,
        bookingEnabled: true,
        establishedYear: 2026,
        staffCount: 1,
        averageRating: 5.0,
        reviewCount: 0,
        startingPriceCents: 8000,
        nextAvailableLabel: 'Tomorrow, 10:00 AM',
        paymentMethods: ['card', 'cash'],
        weeklyHours: store.professionals[0].weeklyHours.map((w) => ({ ...w })),
        services: [
          {
            id: `srv-${Date.now().toString(36)}`,
            providerId: proId,
            name: 'Initial Consultation',
            description: '45-minute introductory session.',
            category: store.settings.categories[0] ?? 'Beauty & Grooming',
            durationMin: 45,
            priceCents: 8000,
            active: true,
          },
        ],
      });
    }

    bumpStoreVersion();
    const res = NextResponse.json({ user: newUser }, { status: 201 });
    res.cookies.set('reserveme_uid', newUser.id, { path: '/', maxAge: 60 * 60 * 24 * 30, sameSite: 'lax' });
    res.cookies.set('reserveme_role', newUser.role, { path: '/', maxAge: 60 * 60 * 24 * 30, sameSite: 'lax' });
    return res;
  }

  const currentUid = cookieStore.get('reserveme_uid')?.value;
  return NextResponse.json({ user: resolveSessionUser(currentUid, 'customer') });
}

export async function DELETE() {
  const res = NextResponse.json({ signedOut: true });
  res.cookies.delete('reserveme_uid');
  res.cookies.delete('reserveme_role');
  return res;
}
