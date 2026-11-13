-- ReserveMe Supabase PostgreSQL Schema & Row-Level Security
-- Supports Customer, Professional, and Admin roles, Google OAuth, Booking Workflows,
-- ReserveMe Wallet, Local Addresses, Multi-Currency & Flat Platform Fees, and Email/WhatsApp Logs

create extension if not exists pgcrypto;

-- 1. Profiles (linked to auth.users when Supabase Auth is active)
create table if not exists public.profiles (
  id text primary key,
  auth_uid uuid unique references auth.users(id) on delete set null,
  name text not null,
  email text not null unique,
  phone text default '',
  role text not null default 'customer' check (role in ('customer', 'professional', 'admin')),
  auth_provider text not null default 'password' check (auth_provider in ('password', 'google', 'admin_provisioned')),
  password_hash text,
  avatar_url text default '/images/pro_avatar_sophia.jpg',
  address text default '',
  city text default 'San Francisco, CA',
  suspended boolean not null default false,
  wallet_balance_cents integer not null default 0,
  saved_payment_methods jsonb not null default '[]'::jsonb,
  wallet_transactions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  last_active_at timestamptz not null default now()
);

-- 2. Professionals (Map & Studio Profiles)
create table if not exists public.professionals (
  id text primary key,
  user_id text not null references public.profiles(id) on delete cascade,
  name text not null,
  business_name text not null,
  tagline text default '',
  category text not null,
  description text default '',
  avatar_url text default '/images/pro_avatar_elena.jpg',
  cover_url text default '/images/hero_reserve_studio.jpg',
  gallery_images jsonb not null default '[]'::jsonb,
  max_gallery_images integer not null default 6,
  phone text default '',
  email text not null,
  website text default '',
  address text default '',
  city text default 'San Francisco',
  neighborhood text default 'Downtown',
  country text default 'United States',
  state text default 'California',
  district text default 'San Francisco',
  landmark text default 'Downtown',
  latitude double precision not null default 37.781,
  longitude double precision not null default -122.425,
  verified boolean not null default false,
  booking_enabled boolean not null default true,
  established_year integer default 2026,
  staff_count integer default 1,
  average_rating numeric(3,1) not null default 5.0,
  review_count integer not null default 0,
  starting_price_cents integer not null default 0,
  average_wait_minutes integer not null default 10,
  next_available_label text default 'Tomorrow, 10:00 AM',
  currency text not null default 'USD',
  platform_fee_cents integer not null default 500,
  payment_methods jsonb not null default '["card","wallet","cash"]'::jsonb,
  weekly_hours jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 3. Services Catalog
create table if not exists public.services (
  id text primary key,
  provider_id text not null references public.professionals(id) on delete cascade,
  name text not null,
  description text default '',
  category text not null,
  duration_min integer not null default 60,
  price_cents integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 4. Bookings / Appointments
create table if not exists public.bookings (
  id text primary key,
  provider_id text not null references public.professionals(id) on delete cascade,
  provider_name text not null,
  provider_business_name text not null,
  provider_avatar_url text default '',
  provider_address text default '',
  service_id text not null,
  service_name text not null,
  service_category text not null,
  duration_min integer not null,
  line_items jsonb not null default '[]'::jsonb,
  subtotal_cents integer not null default 0,
  platform_fee_cents integer not null default 0,
  tax_cents integer not null default 0,
  currency text not null default 'USD',
  customer_id text not null references public.profiles(id) on delete cascade,
  customer_name text not null,
  customer_email text not null,
  customer_phone text default '',
  date text not null,
  time text not null,
  status text not null default 'confirmed' check (status in ('pending', 'confirmed', 'checked_in', 'completed', 'cancelled')),
  payment_status text not null default 'unpaid' check (payment_status in ('paid', 'unpaid')),
  payment_method text not null default 'card',
  price_cents integer not null default 0,
  queue_minutes integer not null default 0,
  queue_order integer not null default 1,
  notes text default '',
  created_at timestamptz not null default now()
);

-- 5. Client Reviews
create table if not exists public.reviews (
  id text primary key,
  provider_id text not null references public.professionals(id) on delete cascade,
  provider_business_name text not null,
  booking_id text,
  service_name text not null,
  customer_id text not null,
  customer_name text not null,
  rating integer not null check (rating between 1 and 5),
  comment text not null,
  reply text default '',
  status text not null default 'published' check (status in ('published', 'flagged')),
  created_at timestamptz not null default now()
);

-- 6. Saved Professionals (Customer Bookmarks)
create table if not exists public.saved_providers (
  customer_id text not null references public.profiles(id) on delete cascade,
  provider_id text not null references public.professionals(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, provider_id)
);

-- 7. Transactional Email Logs (Supabase Custom Email Provider)
create table if not exists public.email_logs (
  id text primary key,
  recipient_email text not null,
  recipient_name text default '',
  subject text not null,
  template text not null,
  body_preview text not null,
  provider text not null default 'outbox',
  delivery_status text not null default 'sent' check (delivery_status in ('sent', 'queued_preview', 'failed')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 8. WhatsApp Queue Notification Logs
create table if not exists public.whatsapp_logs (
  id text primary key,
  recipient_phone text not null,
  recipient_name text default '',
  message text not null,
  provider text not null default 'whatsapp_outbox',
  delivery_status text not null default 'queued_preview' check (delivery_status in ('sent', 'queued_preview', 'failed')),
  created_at timestamptz not null default now()
);

-- 9. Cascading Local Addresses
create table if not exists public.local_addresses (
  id text primary key,
  country text not null,
  state text not null,
  district text not null,
  landmark text not null,
  created_at timestamptz not null default now()
);

-- 10. Platform Settings
create table if not exists public.platform_settings (
  id text primary key default 'default',
  categories jsonb not null default '[]'::jsonb,
  tax_percent numeric(4,2) not null default 8.5,
  booking_lead_hours integer not null default 2,
  email_reminders_enabled boolean not null default true,
  sms_reminders_enabled boolean not null default true,
  whatsapp_enabled boolean not null default true,
  whatsapp_sender_number text not null default '+1 (415) 555-0100',
  auto_notify_next_queue boolean not null default true,
  auto_approve_providers boolean not null default false,
  default_city text not null default 'San Francisco, CA',
  default_currency text not null default 'USD',
  supported_currencies jsonb not null default '["USD","INR","EUR","GBP","CAD","AUD"]'::jsonb,
  default_platform_fee_cents integer not null default 500,
  max_gallery_images_per_pro integer not null default 6,
  available_payment_methods jsonb not null default '["card","wallet","cash","apple_pay","upi","hsa","invoice"]'::jsonb
);

-- Enable Row-Level Security
alter table public.profiles enable row level security;
alter table public.professionals enable row level security;
alter table public.services enable row level security;
alter table public.bookings enable row level security;
alter table public.reviews enable row level security;
alter table public.saved_providers enable row level security;
alter table public.email_logs enable row level security;
alter table public.whatsapp_logs enable row level security;
alter table public.local_addresses enable row level security;
alter table public.platform_settings enable row level security;

-- Helper: check if current Supabase Auth user is an Admin
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
as $$
  select exists (
    select 1 from public.profiles
    where auth_uid = auth.uid() and role = 'admin' and suspended = false
  );
$$;

-- Profiles Policies: self-signup restricted strictly to 'customer'; only Admin can assign 'professional' or 'admin'
create policy "Users can view own profile or admins view all"
  on public.profiles for select
  using (auth_uid = auth.uid() or public.is_admin());

create policy "Self-signup creates customer profile only"
  on public.profiles for insert
  with check (auth_uid = auth.uid() and role = 'customer');

create policy "Users update non-role fields; only admins change roles"
  on public.profiles for update
  using (auth_uid = auth.uid() or public.is_admin())
  with check (
    public.is_admin()
    or (
      auth_uid = auth.uid()
      and role = (select p.role from public.profiles p where p.auth_uid = auth.uid())
    )
  );

-- Public Read Policies
create policy "Public can read active professionals"
  on public.professionals for select
  using (true);

create policy "Only admins create professionals"
  on public.professionals for insert
  with check (public.is_admin());

create policy "Providers update own studio or admins update any"
  on public.professionals for update
  using (
    public.is_admin()
    or exists (select 1 from public.profiles p where p.id = user_id and p.auth_uid = auth.uid() and p.role = 'professional')
  );

create policy "Public can read services"
  on public.services for select
  using (true);

create policy "Public can read published reviews"
  on public.reviews for select
  using (status = 'published' or public.is_admin());

create policy "Public can read local addresses"
  on public.local_addresses for select
  using (true);

create policy "Only admins inspect email logs"
  on public.email_logs for select
  using (public.is_admin());

create policy "Only admins inspect whatsapp logs"
  on public.whatsapp_logs for select
  using (public.is_admin());
