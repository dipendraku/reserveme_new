-- ============================================================================
-- ReserveMe (reserveme.org) Supabase Database Schema & Seed Migration
-- Created: November 13, 2026
-- Description: Establishes complete tables and seed demo data for profiles,
-- professionals, services, bookings, reviews, blogs, logs, and platform settings.
-- ============================================================================

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- 1. Profiles / Users Table
create table if not exists public.profiles (
  id uuid primary key default uuid_generate_v4(),
  email text unique not null,
  name text not null,
  role text not null check (role in ('customer', 'professional', 'admin')),
  phone text,
  avatar_url text,
  address text,
  city text,
  suspended boolean default false,
  wallet_balance_cents integer default 0,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  last_active_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Ensure profiles columns exist if table was already created
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists address text;
alter table public.profiles add column if not exists city text;
alter table public.profiles add column if not exists suspended boolean default false;
alter table public.profiles add column if not exists wallet_balance_cents integer default 0;

-- 2. Professionals Table
create table if not exists public.professionals (
  id text primary key,
  user_id uuid references public.profiles(id) on delete set null,
  business_name text not null,
  name text not null,
  email text,
  phone text,
  website text,
  address text,
  city text,
  category text not null,
  tagline text,
  description text,
  avatar_url text,
  cover_url text,
  latitude double precision not null,
  longitude double precision not null,
  neighborhood text,
  landmark text,
  district text,
  state text,
  country text default 'US',
  currency text default 'USD',
  platform_fee_cents integer default 300,
  max_gallery_images integer default 6,
  payment_methods text[] default array['card', 'wallet', 'cash'],
  gallery_images text[] default array[]::text[],
  starting_price_cents integer default 4500,
  average_rating numeric(3,2) default 5.0,
  review_count integer default 0,
  average_wait_minutes integer default 15,
  booking_enabled boolean default true,
  verified boolean default true,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Ensure all columns exist on professionals if table already existed
alter table public.professionals add column if not exists email text;
alter table public.professionals add column if not exists phone text;
alter table public.professionals add column if not exists website text;
alter table public.professionals add column if not exists address text;
alter table public.professionals add column if not exists city text;
alter table public.professionals add column if not exists neighborhood text;
alter table public.professionals add column if not exists landmark text;
alter table public.professionals add column if not exists district text;
alter table public.professionals add column if not exists state text;
alter table public.professionals add column if not exists country text default 'US';
alter table public.professionals add column if not exists currency text default 'USD';
alter table public.professionals add column if not exists platform_fee_cents integer default 300;
alter table public.professionals add column if not exists max_gallery_images integer default 6;
alter table public.professionals add column if not exists payment_methods text[] default array['card', 'wallet', 'cash'];
alter table public.professionals add column if not exists gallery_images text[] default array[]::text[];
alter table public.professionals add column if not exists starting_price_cents integer default 4500;
alter table public.professionals add column if not exists average_rating numeric(3,2) default 5.0;
alter table public.professionals add column if not exists review_count integer default 0;
alter table public.professionals add column if not exists average_wait_minutes integer default 15;
alter table public.professionals add column if not exists booking_enabled boolean default true;
alter table public.professionals add column if not exists verified boolean default true;

-- 3. Services Table (uses provider_id)
create table if not exists public.services (
  id text primary key,
  provider_id text references public.professionals(id) on delete cascade,
  name text not null,
  category text default 'Beauty & Grooming',
  description text,
  price_cents integer not null,
  duration_min integer not null,
  active boolean default true
);

-- Ensure category column exists and has default
alter table public.services add column if not exists category text default 'Beauty & Grooming';

-- Ensure provider_id column exists if table was previously created with another name
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'services' and column_name = 'provider_id') then
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'services' and column_name = 'professional_id') then
      alter table public.services rename column professional_id to provider_id;
    else
      alter table public.services add column provider_id text references public.professionals(id) on delete cascade;
    end if;
  end if;
end $$;

-- 4. Bookings Table
create table if not exists public.bookings (
  id text primary key,
  customer_id text not null,
  customer_name text not null,
  customer_email text not null,
  provider_id text references public.professionals(id) on delete cascade,
  provider_business_name text not null,
  service_id text,
  service_name text not null,
  date text not null,
  time text not null,
  price_cents integer not null,
  platform_fee_cents integer not null,
  currency text default 'USD',
  payment_method text default 'card',
  status text not null check (status in ('pending', 'confirmed', 'checked_in', 'completed', 'cancelled')),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 5. Reviews Table
create table if not exists public.reviews (
  id text primary key,
  provider_id text references public.professionals(id) on delete cascade,
  booking_id text references public.bookings(id) on delete set null,
  customer_id text not null,
  customer_name text not null,
  rating integer not null check (rating between 1 and 5),
  comment text,
  reply text,
  status text default 'published' check (status in ('published', 'flagged', 'hidden')),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 6. Platform Settings Table
create table if not exists public.platform_settings (
  id integer primary key default 1,
  tax_percent numeric(4,2) default 8.5,
  booking_lead_hours integer default 2,
  default_city text default 'San Francisco, CA',
  default_currency text default 'USD',
  supported_currencies text[] default array['USD', 'INR', 'EUR', 'GBP', 'CAD', 'AUD'],
  default_platform_fee_cents integer default 500,
  max_gallery_images_per_pro integer default 6,
  whatsapp_sender_number text default '+14155550100',
  available_payment_methods text[] default array['card', 'wallet', 'cash', 'apple_pay', 'upi', 'hsa', 'invoice']
);

-- 7. Email Logs Table
create table if not exists public.email_logs (
  id text primary key,
  recipient_email text not null,
  recipient_name text,
  subject text not null,
  template text,
  body_preview text,
  provider text,
  delivery_status text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 8. WhatsApp Logs Table
create table if not exists public.whatsapp_logs (
  id text primary key,
  recipient_phone text not null,
  recipient_name text,
  message text not null,
  provider text,
  delivery_status text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- 9. Blogs Table (image stored in /public/images/, filename in DB)
create table if not exists public.blogs (
  id text primary key,
  title text not null,
  slug text unique not null,
  category text not null,
  summary text not null,
  content text not null,
  image_file_name text,
  author_name text not null,
  published_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- ============================================================================
-- SEED DEMO DATA INSERTION
-- ============================================================================

-- Seed Users / Profiles
insert into public.profiles (id, email, name, role, phone, address, city, wallet_balance_cents)
values
  ('11111111-1111-1111-1111-111111111111', 'maya@example.com', 'Maya Lin', 'customer', '+1 (415) 555-0199', '500 Market St', 'San Francisco, CA', 15000),
  ('22222222-2222-2222-2222-222222222222', 'elena@ateliervance.com', 'Elena Vance', 'professional', '+1 (415) 555-0122', '420 Jackson St', 'San Francisco, CA', 50000),
  ('33333333-3333-3333-3333-333333333333', 'admin@reserveme.org', 'Dipendra Kumar', 'admin', '+977-9802608547', 'New Baneshwar', 'Kathmandu, Nepal', 100000)
on conflict (email) do nothing;

-- Seed Professional Profile
insert into public.professionals (
  id, user_id, business_name, name, email, phone, website, address, city, category, tagline, description, avatar_url, cover_url,
  latitude, longitude, neighborhood, landmark, district, state, country, currency, platform_fee_cents,
  starting_price_cents, average_rating, review_count, average_wait_minutes, booking_enabled, verified
) values (
  'pro-elena',
  '22222222-2222-2222-2222-222222222222',
  'Atelier Vance Hair & Color',
  'Elena Vance',
  'elena@ateliervance.com',
  '+1 (415) 555-0122',
  'https://ateliervance.com',
  '420 Jackson St',
  'San Francisco',
  'Beauty & Grooming',
  'Precision cuts, bespoke balayage, and restorative keratin treatments in Jackson Square.',
  'Atelier Vance is a premier hair and color studio dedicated to architectural cut and finish styling, organic color transformations, and personalized scalp wellness treatments.',
  '/images/pro_avatar_elena.jpg',
  '/images/hero_reserve_studio.jpg',
  37.7952,
  -122.4029,
  'Jackson Square',
  'Historic District',
  'San Francisco',
  'California',
  'US',
  'USD',
  300,
  6500,
  4.9,
  28,
  12,
  true,
  true
) on conflict (id) do nothing;

-- Seed Services (using provider_id and specifying category)
insert into public.services (id, provider_id, name, category, description, price_cents, duration_min, active)
values
  ('srv-1', 'pro-elena', 'Signature Architectural Cut & Finish', 'Beauty & Grooming', 'Precision consultation, wash, bespoke cut, and blowout styling.', 8500, 45, true),
  ('srv-2', 'pro-elena', 'Bespoke Balayage & Gloss', 'Beauty & Grooming', 'Full dimensional hand-painted highlights with root melt and gloss toner.', 18000, 120, true),
  ('srv-3', 'pro-elena', 'Keratin Smoothing Infusion', 'Beauty & Grooming', 'Frizz-defying protein treatment lasting up to 12 weeks.', 22000, 90, true)
on conflict (id) do nothing;

-- Seed Platform Settings
insert into public.platform_settings (id, tax_percent, default_city, default_currency, default_platform_fee_cents)
values (1, 8.5, 'San Francisco, CA', 'USD', 500)
on conflict (id) do nothing;

-- Seed Blogs
insert into public.blogs (id, title, slug, category, summary, content, image_file_name, author_name, published_at)
values
  (
    'blog-1',
    'Optimizing Salon & Studio Wait Times with ReserveMe POS',
    'optimizing-salon-wait-times-reserveme-pos',
    'Operations',
    'Learn how professional stylists and salon owners use ReserveMe point of sale and queue reordering to reduce customer wait times by 35%.',
    'Running a busy studio requires precise time management. With ReserveMe POS terminal, professionals can instantly add ongoing services, calculate itemized totals with flat platform fees and taxes, and automatically notify the next queued customer via Email and WhatsApp.',
    'studio_detail_1.jpg',
    'Elena Vance',
    '2026-11-10T09:00:00Z'
  ),
  (
    'blog-2',
    'Why Map Discovery and Verified Badges Matter for Local Specialists',
    'why-map-discovery-verified-badges-matter',
    'Growth',
    'Discover how portrait image markers on interactive Google Maps help customers instantly spot available neighborhood professionals.',
    'When customers open ReserveMe, they see verified local specialists pinned on a live map with green and red availability indicators. This real-time visibility bridges the gap between digital discovery and immediate local service bookings.',
    'bento_workspace_cockpit.jpg',
    'Dipendra Kumar',
    '2026-11-08T14:30:00Z'
  )
on conflict (id) do nothing;
