begin;

alter table public.airports
    rename column score to display_priority;

alter table public.airports
    drop constraint airports_airport_type_check,
    add column source_type text,
    add column operational_status text not null default 'unknown'
        check (operational_status in ('open', 'closed', 'unknown')),
    add column gps_code text,
    add column local_code text;

update public.airports
set source_type = airport_type,
    operational_status = case when airport_type = 'closed' then 'closed' else 'unknown' end,
    airport_type = case when airport_type = 'closed' then 'unknown' else airport_type end;

alter table public.airports
    alter column source_type set not null,
    alter column source_type set default 'unknown',
    add constraint airports_source_type_check check (btrim(source_type) <> ''),
    add constraint airports_airport_type_check check (airport_type in (
        'large_airport', 'medium_airport', 'small_airport', 'heliport',
        'seaplane_base', 'balloonport', 'unknown'
    ));

commit;
