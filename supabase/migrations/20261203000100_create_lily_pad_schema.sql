begin;

create table public.airports (
    id bigint generated always as identity primary key,
    source_airport_id bigint not null unique check (source_airport_id > 0),
    source_ident text not null check (btrim(source_ident) <> ''),
    iata_code text check (iata_code ~ '^[A-Z]{3}$'),
    icao_code text check (btrim(icao_code) <> ''),
    name text not null check (btrim(name) <> ''),
    airport_type text not null check (airport_type in (
        'large_airport', 'medium_airport', 'small_airport', 'heliport',
        'seaplane_base', 'balloonport', 'closed'
    )),
    municipality text check (btrim(municipality) <> ''),
    region_name text check (btrim(region_name) <> ''),
    country_name text not null check (btrim(country_name) <> ''),
    iso_country text not null check (iso_country ~ '^[A-Z]{2}$'),
    iso_region text not null check (btrim(iso_region) <> ''),
    scheduled_service boolean not null,
    latitude_deg double precision not null check (latitude_deg between -90 and 90),
    longitude_deg double precision not null check (longitude_deg between -180 and 180),
    score integer not null default 0 check (score >= 0),
    catalog_active boolean not null default true
);

-- Retired records may retain their old codes for saved trip display.
create unique index airports_active_iata_idx
    on public.airports (iata_code)
    where catalog_active and iata_code is not null;

create table public.routes (
    origin_airport_id bigint not null references public.airports (id) on delete restrict,
    destination_airport_id bigint not null references public.airports (id) on delete restrict,
    display_order smallint not null check (display_order > 0),
    primary key (origin_airport_id, destination_airport_id),
    unique (origin_airport_id, display_order),
    check (origin_airport_id <> destination_airport_id)
);

comment on table public.routes is
    'Directed sample connections for exploration. No commercial availability is implied.';

create table public.profiles (
    id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
    display_name text check (char_length(btrim(display_name)) between 1 and 100),
    created_at timestamptz not null default now()
);

create table public.itineraries (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    title text not null default 'Untitled itinerary'
        check (char_length(btrim(title)) between 1 and 120),
    start_airport_id bigint references public.airports (id) on delete restrict,
    created_at timestamptz not null default now()
);

create table public.itinerary_legs (
    id uuid primary key default gen_random_uuid(),
    itinerary_id uuid not null references public.itineraries (id) on delete cascade,
    position integer not null check (position > 0),
    origin_airport_id bigint not null references public.airports (id) on delete restrict,
    destination_airport_id bigint not null references public.airports (id) on delete restrict,
    departure_date date check (isfinite(departure_date)),
    unique (itinerary_id, position),
    check (origin_airport_id <> destination_airport_id)
);

create table public.favorites (
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    airport_id bigint not null references public.airports (id) on delete restrict,
    created_at timestamptz not null default now(),
    primary key (user_id, airport_id)
);

create index routes_destination_idx on public.routes (destination_airport_id);
create index itineraries_user_created_idx on public.itineraries (user_id, created_at desc);
create index itineraries_start_airport_idx on public.itineraries (start_airport_id);
create index itinerary_legs_origin_idx on public.itinerary_legs (origin_airport_id);
create index itinerary_legs_destination_idx on public.itinerary_legs (destination_airport_id);
create index favorites_airport_idx on public.favorites (airport_id);

alter table public.airports enable row level security;
alter table public.routes enable row level security;
alter table public.profiles enable row level security;
alter table public.itineraries enable row level security;
alter table public.itinerary_legs enable row level security;
alter table public.favorites enable row level security;

revoke all on table
    public.airports, public.routes, public.profiles,
    public.itineraries, public.itinerary_legs, public.favorites
from public, anon, authenticated;

grant select on public.airports, public.routes to anon, authenticated;

grant select on public.profiles to authenticated;
grant insert (display_name), update (display_name) on public.profiles to authenticated;

grant select, delete on public.itineraries to authenticated;
grant insert (title, start_airport_id), update (title, start_airport_id)
    on public.itineraries to authenticated;

grant select, delete on public.itinerary_legs to authenticated;
grant insert (itinerary_id, position, origin_airport_id, destination_airport_id, departure_date)
    on public.itinerary_legs to authenticated;
grant update (position, origin_airport_id, destination_airport_id, departure_date)
    on public.itinerary_legs to authenticated;

grant select, delete on public.favorites to authenticated;
grant insert (airport_id) on public.favorites to authenticated;

create policy airports_public_read on public.airports
    for select to anon, authenticated using (true);

create policy routes_public_read on public.routes
    for select to anon, authenticated using (true);

create policy profiles_owner on public.profiles
    for all to authenticated
    using (id = (select auth.uid()))
    with check (id = (select auth.uid()));

create policy itineraries_owner on public.itineraries
    for all to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));

create policy itinerary_legs_parent_owner on public.itinerary_legs
    for all to authenticated
    using (
        exists (
            select 1 from public.itineraries as i
            where i.id = itinerary_legs.itinerary_id
              and i.user_id = (select auth.uid())
        )
    )
    with check (
        exists (
            select 1 from public.itineraries as i
            where i.id = itinerary_legs.itinerary_id
              and i.user_id = (select auth.uid())
        )
    );

create policy favorites_owner on public.favorites
    for all to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));

commit;
