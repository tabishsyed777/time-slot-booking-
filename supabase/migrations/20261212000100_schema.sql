-- Slotly has one calendar per shop and one immutable account type per Auth user.
create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
create schema slotly_private;
revoke all on schema slotly_private from public, anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  account_type text not null check (account_type in ('customer','owner'))
);

-- Signup metadata is consulted exactly once. Subsequent user metadata changes
-- cannot grant ownership, change the role or upgrade a plan.
create function slotly_private.new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id, account_type) values
    (new.id, case when new.raw_user_meta_data->>'account_type' = 'owner' then 'owner' else 'customer' end);
  return new;
end $$;
create trigger slotly_create_profile after insert on auth.users
  for each row execute function slotly_private.new_profile();
insert into public.profiles(id, account_type) select id, 'customer' from auth.users on conflict do nothing;

create function slotly_private.valid_hours(h jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare span jsonb; opened boolean := false;
begin
  if jsonb_typeof(h) <> 'array' or jsonb_array_length(h) <> 7 then return false; end if;
  for span in select value from jsonb_array_elements(h) loop
    if span = 'null'::jsonb then continue; end if;
    if jsonb_typeof(span) <> 'object' then return false; end if;
    if span - 'open' - 'close' <> '{}'::jsonb
      or jsonb_typeof(span->'open') is distinct from 'number' or jsonb_typeof(span->'close') is distinct from 'number'
      or span->>'open' !~ '^[0-9]{1,4}$' or span->>'close' !~ '^[0-9]{1,4}$'
      or (span->>'open')::int >= (span->>'close')::int or (span->>'close')::int >= 1440 then return false; end if;
    opened := true;
  end loop;
  return opened;
end $$;

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles,
  name text not null check (char_length(trim(name)) between 2 and 60 and name ~ '[[:alpha:]]'),
  category text not null check (category in ('Salon','Clinic','Tutor')),
  area text not null check (char_length(trim(area)) between 2 and 50 and area ~ '[[:alnum:]]'),
  address text not null check (char_length(trim(address)) between 3 and 150 and address ~ '[[:alnum:]]'),
  cover text not null check (cover in ('aura','barber','glow','pearl','revive','care','arjun','melody','fluent')),
  -- Sun..Sat, minutes since midnight, Asia/Kolkata. Null means closed.
  hours jsonb not null default '[null,{"open":540,"close":1080},{"open":540,"close":1080},{"open":540,"close":1080},{"open":540,"close":1080},{"open":540,"close":1080},{"open":540,"close":1080}]'
    check (slotly_private.valid_hours(hours)),
  pro_until timestamptz,
  created_at timestamptz not null default now()
);
create table public.services (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 60 and name ~ '[[:alpha:]]'),
  price int not null check (price between 1 and 100000),
  duration int not null check (duration between 5 and 720),
  created_at timestamptz not null default now()
);
create unique index services_per_business on public.services(business_id,lower(name));
create table public.holidays (
  business_id uuid not null references public.businesses on delete cascade,
  day date not null check (isfinite(day)),
  name text not null check (char_length(trim(name)) between 1 and 45 and name ~ '[[:alpha:]]'),
  primary key (business_id,day)
);
create table public.favorites (
  customer_id uuid not null references public.profiles on delete cascade,
  business_id uuid not null references public.businesses on delete cascade,
  primary key(customer_id, business_id)
);
create table public.customer_notes (
  business_id uuid not null references public.businesses on delete cascade,
  customer_id uuid not null references public.profiles on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  primary key(business_id,customer_id)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles,
  business_id uuid not null references public.businesses,
  customer_name text not null check (char_length(trim(customer_name)) between 2 and 60
    and customer_name ~ '^[[:alpha:]][[:alpha:][:space:].’''̀-ͯऀ-ॿ-]+$' and customer_name ~ '[[:alpha:]].*[[:alpha:]]'),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  -- A snapshot: deleting or changing a service never changes an existing visit.
  service_id uuid not null,
  service_name text not null,
  price int not null check (price between 1 and 100000),
  duration int not null check (duration between 5 and 720),
  day date not null check (isfinite(day)),
  start_minute int not null check (start_minute >= 0 and start_minute + duration <= 1440),
  status text not null default 'pending' check (status in ('pending','confirmed','completed','rejected','cancelled')),
  reminder boolean not null default false,
  payment text not null default 'venue' check (payment in ('venue','paid','refund_pending','refunded')),
  rating int check (rating is null or (rating between 1 and 5 and status='completed')),
  created_at timestamptz not null default now(),
  -- Half-open intervals permit adjacent visits, not partial overlaps. PostgreSQL
  -- also checks concurrent inserts and reschedules before either can commit.
  constraint business_no_overlap exclude using gist (
    business_id with =, day with =, (int4range(start_minute,start_minute + duration,'[)')) with &&
  ) where (status not in ('cancelled','rejected')),
  constraint customer_no_overlap exclude using gist (
    customer_id with =, day with =, (int4range(start_minute,start_minute + duration,'[)')) with &&
  ) where (status not in ('cancelled','rejected'))
);
create index bookings_business_day on public.bookings(business_id,day);
create index bookings_customer_day on public.bookings(customer_id,day);

-- The provider identifiers and payment ledger are never accessible to browsers.
create table public.billing_links (
  id text primary key,
  payer_id uuid not null references public.profiles,
  business_id uuid not null references public.businesses,
  booking_id uuid unique references public.bookings,
  amount int not null check (amount > 0), -- paise
  plan_id text,
  closed boolean not null default false,
  created_at timestamptz not null default now(),
  check ((booking_id is null and plan_id is not null and amount = 29900 and id ~ '^sub_[A-Za-z0-9]+$') or
         (booking_id is not null and plan_id is null and id ~ '^order_[A-Za-z0-9]+$'))
);
create unique index one_open_subscription on public.billing_links(business_id) where booking_id is null and not closed;
create table public.billing_payments (
  id text primary key check (id ~ '^pay_[A-Za-z0-9]+$'),
  link_id text not null references public.billing_links,
  amount int not null check(amount > 0),
  paid_through timestamptz,
  created_at timestamptz not null default now()
);
create unique index one_charge_per_order on public.billing_payments(link_id) where paid_through is null;

-- Direct table reads are private. Public discovery is a separate, limited
-- projection. No end user has INSERT/UPDATE/DELETE or billing table access.
alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.services enable row level security;
alter table public.holidays enable row level security;
alter table public.bookings enable row level security;
alter table public.favorites enable row level security;
alter table public.customer_notes enable row level security;
alter table public.billing_links enable row level security;
alter table public.billing_payments enable row level security;
revoke all on public.profiles,public.businesses,public.services,public.holidays,public.bookings,
  public.favorites,public.customer_notes,public.billing_links,public.billing_payments from public,anon,authenticated;
grant select on public.profiles,public.businesses,public.services,public.holidays,public.bookings,
  public.favorites,public.customer_notes to authenticated;
grant select on public.businesses,public.bookings,public.billing_payments to service_role;
grant select,insert,update on public.billing_links to service_role;

create policy own_profile on public.profiles for select to authenticated using (id=(select auth.uid()));
create policy own_business on public.businesses for select to authenticated using (owner_id=(select auth.uid()));
create policy own_services on public.services for select to authenticated using
  (business_id in (select id from public.businesses where owner_id=(select auth.uid())));
create policy own_holidays on public.holidays for select to authenticated using
  (business_id in (select id from public.businesses where owner_id=(select auth.uid())));
create policy own_bookings on public.bookings for select to authenticated using
  (customer_id=(select auth.uid()) or business_id in (select id from public.businesses where owner_id=(select auth.uid())));
create policy own_favorites on public.favorites for select to authenticated using (customer_id=(select auth.uid()));
create policy own_pro_notes on public.customer_notes for select to authenticated using
  (business_id in (select id from public.businesses where owner_id=(select auth.uid()) and pro_until>now()));
