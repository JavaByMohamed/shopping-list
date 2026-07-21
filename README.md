# Shared Grocery List (Expo + iOS + Android)

This project is a production-ready Expo app skeleton for a **live shared grocery list** where house members can:

- Create or join a household
- Add items with `name + amount + unit (piece/liter/kg)`
- Remove items
- See updates in real-time across all connected devices

## 1. Tech stack

- Expo (React Native, TypeScript)
- Supabase (Postgres + Realtime)
- EAS Build/Submit for production releases

## 2. Quick start

1. Install dependencies:

```bash
npm install
```

2. Copy environment variables:

```bash
cp .env.example .env
```

3. Fill in your Supabase project values in `.env`.

4. Run:

```bash
npm run start
```

## 3. Supabase schema (run in SQL editor)

```sql
create extension if not exists "pgcrypto";

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  household_name text not null
    check (char_length(trim(household_name)) >= 2),
  join_code text not null unique
    check (
      char_length(trim(join_code)) between 4 and 20
      and join_code = upper(join_code)
      and join_code ~ '^[A-Z0-9_-]+$'
    ),
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  member_name text not null check (char_length(trim(member_name)) >= 2),
  created_at timestamptz not null default now()
);

do $$ begin
  create type grocery_unit as enum ('piece', 'liter', 'kg');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  amount numeric(10,2) not null check (amount > 0),
  unit grocery_unit not null,
  added_by text not null,
  created_at timestamptz not null default now()
);

alter publication supabase_realtime add table public.grocery_items;
```

If you created tables before this update, run this migration too:

```sql
alter table public.households add column if not exists join_code text;
alter table public.households add column if not exists household_name text;

update public.households
set join_code = upper(substr(replace(id::text, '-', ''), 1, 8))
where join_code is null;

update public.households
set household_name = join_code
where household_name is null or char_length(trim(household_name)) = 0;

alter table public.households
alter column household_name set not null;

create unique index if not exists households_join_code_unique on public.households(join_code);
```

## 4. Row Level Security (minimum setup)

For a real production deployment, enable RLS and use authenticated users:

1. Enable RLS on tables.
2. Add policies based on household membership.
3. Add Supabase Auth (email magic link or phone OTP) and map users to households.

If you use the in-app **rename household** feature with anonymous access, ensure an update policy exists on `public.households`.

> Current app logic is optimized for fast launch and demo/prototype production bootstrapping. Strengthen RLS/auth before public release.

## 5. Build for stores

1. Login:

```bash
npx eas login
```

2. Configure:

```bash
npx eas build:configure
```

3. Build:

```bash
npx eas build --platform ios --profile production
npx eas build --platform android --profile production
```

4. Submit:

```bash
npx eas submit --platform ios
npx eas submit --platform android
```
