-- Run as the local database owner after tests/fixtures/catalog.sql, with psql ON_ERROR_STOP.
begin;

do $$
declare
    alpha bigint;
    bravo bigint;
    imported_id bigint;
    replacement_id bigint;
    fixture_user constant uuid := '00000000-0000-4000-8000-000000000001';
    trip uuid;
    first_leg uuid;
    second_leg uuid;
begin
    select id into strict alpha from public.airports where source_airport_id = 900000001;
    select id into strict bravo from public.airports where source_airport_id = 900000002;
    update public.airports set catalog_active = true where id in (alpha, bravo);
    insert into public.routes values (alpha, bravo, 1) on conflict do nothing;

    -- Refresh by provider ID and retain the internal ID.
    insert into public.airports (
        source_airport_id, source_ident, iata_code, name, airport_type,
        country_name, iso_country, iso_region, scheduled_service, latitude_deg, longitude_deg
    ) values (
        900000001, 'LP-TEST-ALPHA', 'QZX', 'Refreshed Test Alpha', 'large_airport',
        'United States', 'US', 'US-AK', true, 65, -179.5
    )
    on conflict (source_airport_id) do update set name = excluded.name
    returning id into imported_id;
    if imported_id <> alpha then
        raise exception 'Catalog refresh changed the airport ID';
    end if;

    begin
        update public.airports set iata_code = 'QZX' where id = bravo;
        raise exception 'Two active airports accepted the same IATA code';
    exception when unique_violation then null;
    end;

    begin
        insert into public.routes values (alpha, bravo, 2);
        raise exception 'Duplicate route primary key accepted';
    exception when unique_violation then null;
    end;

    begin
        insert into public.routes values (alpha, -1, 2);
        raise exception 'Unknown route airport accepted';
    exception when foreign_key_violation then null;
    end;

    begin
        update public.airports set latitude_deg = 91 where id = bravo;
        raise exception 'Out-of-range latitude accepted';
    exception when check_violation then null;
    end;

    insert into auth.users (id) values (fixture_user);
    insert into public.profiles (id, display_name) values (fixture_user, 'Fixture owner');
    insert into public.itineraries (user_id, start_airport_id)
        values (fixture_user, alpha) returning id into trip;
    insert into public.itinerary_legs
        (itinerary_id, position, origin_airport_id, destination_airport_id, departure_date)
        values (trip, 1, alpha, bravo, date '2030-01-05') returning id into first_leg;
    insert into public.itinerary_legs
        (itinerary_id, position, origin_airport_id, destination_airport_id, departure_date)
        values (trip, 2, alpha, bravo, date '2030-01-14') returning id into second_leg;
    if first_leg = second_leg or (
        select count(*) from public.itinerary_legs where itinerary_id = trip
    ) <> 2 then
        raise exception 'Repeated segments did not retain distinct leg IDs';
    end if;

    begin
        insert into public.itinerary_legs
            (itinerary_id, position, origin_airport_id, destination_airport_id)
            values (trip, 1, bravo, alpha);
        raise exception 'Duplicate itinerary position accepted';
    exception when unique_violation then null;
    end;

    begin
        insert into public.itinerary_legs
            (itinerary_id, position, origin_airport_id, destination_airport_id)
            values ('00000000-0000-4000-8000-000000000099', 1, alpha, bravo);
        raise exception 'Unknown parent itinerary accepted';
    exception when foreign_key_violation then null;
    end;

    insert into public.favorites (user_id, airport_id) values (fixture_user, alpha);
    begin
        insert into public.favorites (user_id, airport_id) values (fixture_user, alpha);
        raise exception 'Duplicate favorite primary key accepted';
    exception when unique_violation then null;
    end;

    -- Retire the previous airport, then assign its code to a distinct record.
    update public.airports set catalog_active = false where id = alpha;
    insert into public.airports (
        source_airport_id, source_ident, iata_code, name, airport_type,
        country_name, iso_country, iso_region, scheduled_service, latitude_deg, longitude_deg
    ) values (
        900000003, 'LP-TEST-REPLACEMENT', 'QZX', 'Replacement Test Alpha', 'large_airport',
        'United States', 'US', 'US-AK', true, 66, -179
    ) returning id into replacement_id;
    if replacement_id = alpha or (
        select id from public.airports where catalog_active and iata_code = 'QZX'
    ) is distinct from replacement_id or not exists (
        select 1 from public.itinerary_legs as leg
        join public.airports as airport on airport.id = leg.origin_airport_id
        where leg.id = first_leg and airport.id = alpha
          and airport.iata_code = 'QZX' and not airport.catalog_active
    ) then
        raise exception 'IATA reassignment altered a historical airport reference';
    end if;

    begin
        delete from public.airports where id = alpha;
        raise exception 'Referenced airport was deleted';
    exception when foreign_key_violation then null;
    end;

    delete from public.itineraries where id = trip;
    if exists (select 1 from public.itinerary_legs where itinerary_id = trip)
       or not exists (select 1 from public.favorites where user_id = fixture_user) then
        raise exception 'Itinerary deletion did not isolate its leg cascade';
    end if;

    insert into public.itineraries (user_id) values (fixture_user) returning id into trip;
    insert into public.itinerary_legs
        (itinerary_id, position, origin_airport_id, destination_airport_id)
        values (trip, 1, alpha, bravo);
    delete from auth.users where id = fixture_user;
    if exists (select 1 from public.profiles where id = fixture_user)
       or exists (select 1 from public.itineraries where user_id = fixture_user)
       or exists (select 1 from public.itinerary_legs where itinerary_id = trip)
       or exists (select 1 from public.favorites where user_id = fixture_user)
       or not exists (select 1 from public.airports where id = alpha) then
        raise exception 'Account deletion failed or removed catalog data';
    end if;
end;
$$;

rollback;
