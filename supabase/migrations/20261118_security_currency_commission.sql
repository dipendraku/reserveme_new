-- ReserveMe migration: two-step authentication, multi-market currency,
-- application-level SMTP settings, commission ledger and governance tables.
-- Safe to run more than once (idempotent).

-- 1. Profiles: market + two-step authentication columns -----------------------
alter table public.profiles
  add column if not exists country_code text,
  add column if not exists currency text,
  add column if not exists two_factor_enabled boolean not null default false,
  add column if not exists two_factor_method text,
  add column if not exists two_factor_enabled_at timestamptz;

alter table public.profiles
  drop constraint if exists profiles_two_factor_method_check;
alter table public.profiles
  add constraint profiles_two_factor_method_check
  check (two_factor_method is null or two_factor_method in ('email', 'authenticator'));

-- Server-only secrets live in their own table so a user reading their own
-- profile row can never see the TOTP seed or the recovery codes.
create table if not exists public.user_two_factor_secrets (
  user_id text primary key references public.profiles(id) on delete cascade,
  secret text,
  recovery_codes jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. Platform settings: multi-market, units and SMTP -------------------------
alter table public.platform_settings
  add column if not exists served_countries jsonb not null default '[]'::jsonb,
  add column if not exists units jsonb not null default
    '{"distanceUnit":"km","timeFormat":"12h","currencyDisplay":"symbol"}'::jsonb,
  add column if not exists two_step_auth_enabled boolean not null default false,
  add column if not exists two_factor_policy jsonb not null default
    '{"enabled":false,"methods":{"email":true,"authenticator":true},"requireFor":{"admin":false,"professional":false,"customer":false}}'::jsonb,
  add column if not exists smtp jsonb not null default '{}'::jsonb;

-- 3. Provider commission configuration --------------------------------------
create table if not exists public.provider_commission_configs (
  provider_id text primary key references public.professionals(id) on delete cascade,
  model text not null default 'per_reservation'
    check (model in ('per_reservation', 'monthly_rental')),
  percent_bps integer not null default 0,
  per_reservation_fee_cents integer not null default 0,
  monthly_fee_cents integer not null default 0,
  currency text not null default 'USD',
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 4. Commission charges (settlement ledger) ---------------------------------
create table if not exists public.commission_charges (
  id text primary key,
  provider_id text not null references public.professionals(id) on delete cascade,
  provider_business_name text not null default '',
  provider_name text,
  type text not null check (type in ('reservation', 'monthly')),
  booking_id text references public.bookings(id) on delete set null,
  period_key text not null,
  description text not null default '',
  amount_cents integer not null default 0,
  currency text not null default 'USD',
  status text not null default 'due'
    check (status in ('due', 'pending_confirmation', 'settled')),
  payment_method text,
  payment_reference text,
  paid_at timestamptz,
  settled_at timestamptz,
  settled_by text,
  created_at timestamptz not null default now(),
  unique (provider_id, type, period_key)
);

create index if not exists commission_charges_provider_status_idx
  on public.commission_charges (provider_id, status);

-- 5. Governance: audit trail and provider subscriptions ----------------------
create table if not exists public.audit_logs (
  id text primary key,
  actor_id text,
  actor_name text not null default '',
  actor_role text not null default 'admin',
  action text not null,
  entity_type text not null default '',
  entity_id text not null default '',
  description text not null default '',
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_at_idx on public.audit_logs (created_at desc);

create table if not exists public.subscription_plans (
  id text primary key,
  name text not null,
  description text not null default '',
  price_cents_per_month integer not null default 0,
  price_cents_per_year integer not null default 0,
  currency text not null default 'USD',
  features jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.provider_subscriptions (
  id text primary key,
  provider_id text not null references public.professionals(id) on delete cascade,
  plan_id text not null references public.subscription_plans(id) on delete restrict,
  status text not null default 'active'
    check (status in ('active', 'expired', 'cancelled', 'suspended')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'yearly')),
  started_at timestamptz not null default now(),
  renews_at timestamptz,
  created_at timestamptz not null default now()
);

-- 6. Row-level security -----------------------------------------------------
alter table public.provider_commission_configs enable row level security;
alter table public.commission_charges enable row level security;
alter table public.audit_logs enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.provider_subscriptions enable row level security;

drop policy if exists "Admins manage commission configs" on public.provider_commission_configs;
create policy "Admins manage commission configs"
  on public.provider_commission_configs for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins inspect commission charges" on public.commission_charges;
create policy "Admins inspect commission charges"
  on public.commission_charges for select
  using (public.is_admin());

drop policy if exists "Admins write commission charges" on public.commission_charges;
create policy "Admins write commission charges"
  on public.commission_charges for insert
  with check (public.is_admin());

drop policy if exists "Admins update commission charges" on public.commission_charges;
create policy "Admins update commission charges"
  on public.commission_charges for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins read audit logs" on public.audit_logs;
create policy "Admins read audit logs"
  on public.audit_logs for select
  using (public.is_admin());

drop policy if exists "Admins write audit logs" on public.audit_logs;
create policy "Admins write audit logs"
  on public.audit_logs for insert
  with check (public.is_admin());

drop policy if exists "Public can read active subscription plans" on public.subscription_plans;
create policy "Public can read active subscription plans"
  on public.subscription_plans for select
  using (active or public.is_admin());

drop policy if exists "Admins manage subscription plans" on public.subscription_plans;
create policy "Admins manage subscription plans"
  on public.subscription_plans for all
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins inspect provider subscriptions" on public.provider_subscriptions;
create policy "Admins inspect provider subscriptions"
  on public.provider_subscriptions for select
  using (public.is_admin());

drop policy if exists "Admins manage provider subscriptions" on public.provider_subscriptions;
create policy "Admins manage provider subscriptions"
  on public.provider_subscriptions for all
  using (public.is_admin()) with check (public.is_admin());

-- Rows are owned by the API server (service role). The secrets table gets RLS
-- enabled with no policies, so only the service role can read it.
alter table public.user_two_factor_secrets enable row level security;
