-- Run as the local database owner after tests/fixtures/catalog.sql, with psql ON_ERROR_STOP.
begin;

insert into auth.users (id) values
    ('00000000-0000-4000-8000-000000000011'),
    ('00000000-0000-4000-8000-000000000012');

set local role anon;
set local request.jwt.claims = '{"role":"anon"}';

do $$
declare
    target_table text;
    operation text;
begin
    if not exists (select 1 from public.airports where source_airport_id = 900000001)
       or not exists (select 1 from public.routes where display_order = 1) then
        raise exception 'Anonymous catalog reads failed';
    end if;

    foreach target_table in array array['profiles', 'itineraries', 'itinerary_legs', 'favorites']
    loop
        begin
            execute format('select 1 from public.%I limit 1', target_table);
            raise exception 'Anonymous access to % was allowed', target_table;
        exception when insufficient_privilege then null;
        end;
    end loop;

    foreach target_table in array array['airports', 'routes']
    loop
        foreach operation in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']
        loop
            if has_table_privilege(current_user, 'public.' || target_table, operation) then
                raise exception 'Anonymous catalog permission % on %', operation, target_table;
            end if;
        end loop;
    end loop;

    begin
        update public.airports set display_priority = 0;
        raise exception 'Anonymous airport write was allowed';
    exception when insufficient_privilege then null;
    end;
end;
$$;

reset role;
set local role authenticated;
set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000011"}';

do $$
declare
    alpha bigint;
    bravo bigint;
    trip uuid;
begin
    select id into strict alpha from public.airports where source_airport_id = 900000001;
    select id into strict bravo from public.airports where source_airport_id = 900000002;
    insert into public.profiles (display_name) values ('User One');
    insert into public.itineraries (title, start_airport_id)
        values ('User One trip', alpha) returning id into trip;
    perform set_config('lily_pad_test.user_one_trip', trip::text, true);
    insert into public.itinerary_legs
        (itinerary_id, position, origin_airport_id, destination_airport_id)
        values (trip, 1, alpha, bravo), (trip, 2, alpha, bravo);
    insert into public.favorites (airport_id) values (alpha);
    update public.itinerary_legs set departure_date = date '2030-01-05'
        where itinerary_id = trip and position = 1;
    if not found or (
        select count(*) from public.itinerary_legs where itinerary_id = trip
    ) <> 2 then
        raise exception 'Owner could not read or update their repeated segments';
    end if;
end;
$$;

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000012"}';

do $$
declare
    alpha bigint;
    bravo bigint;
    own_trip uuid;
    other_trip uuid := current_setting('lily_pad_test.user_one_trip')::uuid;
    target_table text;
    operation text;
begin
    select id into strict alpha from public.airports where source_airport_id = 900000001;
    select id into strict bravo from public.airports where source_airport_id = 900000002;
    insert into public.profiles (display_name) values ('User Two');
    insert into public.itineraries (title) values ('User Two trip') returning id into own_trip;
    insert into public.itinerary_legs
        (itinerary_id, position, origin_airport_id, destination_airport_id)
        values (own_trip, 1, bravo, alpha);
    insert into public.favorites (airport_id) values (alpha);

    if (select count(*) from public.profiles) <> 1
       or (select count(*) from public.itineraries) <> 1
       or (select count(*) from public.itinerary_legs) <> 1
       or (select count(*) from public.favorites) <> 1
       or exists (select 1 from public.itineraries where id = other_trip) then
        raise exception 'User Two cannot read their own data in isolation';
    end if;

    update public.itineraries set title = 'Changed' where id = other_trip;
    if found then raise exception 'Cross-account itinerary update succeeded'; end if;
    delete from public.itineraries where id = other_trip;
    if found then raise exception 'Cross-account itinerary deletion succeeded'; end if;
    delete from public.itinerary_legs where itinerary_id = other_trip;
    if found then raise exception 'Cross-account leg deletion succeeded'; end if;

    begin
        insert into public.itinerary_legs
            (itinerary_id, position, origin_airport_id, destination_airport_id)
            values (other_trip, 3, alpha, bravo);
        raise exception 'Cross-account leg insert succeeded';
    exception when insufficient_privilege then null;
    end;

    begin
        insert into public.favorites (user_id, airport_id)
            values ('00000000-0000-4000-8000-000000000011', bravo);
        raise exception 'Explicit favorite owner was writable';
    exception when insufficient_privilege then null;
    end;

    foreach target_table in array array['airports', 'routes']
    loop
        foreach operation in array array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']
        loop
            if has_table_privilege(current_user, 'public.' || target_table, operation) then
                raise exception 'Authenticated catalog permission % on %', operation, target_table;
            end if;
        end loop;
    end loop;

    begin
        delete from public.routes;
        raise exception 'Authenticated route deletion was allowed';
    exception when insufficient_privilege then null;
    end;
end;
$$;

set local request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000011"}';

do $$
begin
    if (select count(*) from public.profiles) <> 1
       or (select count(*) from public.itineraries) <> 1
       or (select count(*) from public.itinerary_legs) <> 2
       or (select count(*) from public.favorites) <> 1
       or not exists (select 1 from public.itineraries where title = 'User One trip') then
        raise exception 'User One data changed or User Two data leaked';
    end if;
end;
$$;

reset role;
rollback;
