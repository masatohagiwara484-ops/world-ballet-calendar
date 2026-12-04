-- 010: performance nights — the individual performances inside a run.
--
-- A `performances` row is a RUN (start_date → end_date). Not every night inside
-- a run is a performance, so the site must never present the span as nightly
-- shows. This table holds each night the house actually publishes: its date,
-- local curtain time, status and (when announced) the principal cast.
-- Spec: docs/features/performance-nights-spec.md
--
-- Dates and times are VENUE-LOCAL (the house's own clock); the timezone is
-- derived from the company's city (src/lib/geo.ts timezoneOf).
--
-- Same trust gate as performances: crawled nights land as 'pending' and are
-- public only once the owner approves them ('published').

create table if not exists public.performance_nights (
  id                uuid primary key default gen_random_uuid(),
  performance_id    text not null references public.performances(id) on delete cascade,
  date              date not null,
  start_time        time,
  status            text not null default 'scheduled'
                    check (status in ('scheduled', 'sold_out', 'cancelled', 'changed')),
  venue             text,
  ticket_url        text,
  -- [{ "role": "Clara", "name": "…", "person_slug": "…" }] — principal roles only.
  -- An empty array means "not announced", never "no cast".
  cast_members      jsonb not null default '[]'::jsonb,
  cast_announced_on date,
  note              text,
  source_url        text,
  last_verified     timestamptz,
  content_hash      text not null,
  review_status     text not null default 'pending'
                    check (review_status in ('published', 'pending', 'rejected')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- One row per night and curtain (matinée + evening on one date are two rows).
-- NULL start_time is folded to 00:00 so an untimed night is still unique.
create unique index if not exists performance_nights_unique
  on public.performance_nights (performance_id, date, coalesce(start_time, '00:00'::time));

create index if not exists idx_performance_nights_date
  on public.performance_nights (date);
create index if not exists idx_performance_nights_review_status
  on public.performance_nights (review_status);

drop trigger if exists performance_nights_set_updated_at on public.performance_nights;
create trigger performance_nights_set_updated_at
  before update on public.performance_nights
  for each row execute function public.set_updated_at();

-- Public may read approved nights only; writes are service-role only.
alter table public.performance_nights enable row level security;
drop policy if exists performance_nights_public_read on public.performance_nights;
create policy performance_nights_public_read
  on public.performance_nights
  for select
  using (review_status = 'published');
