-- Load explicitly on the disposable local database. These airports and connections are fictional.
begin;

insert into public.airports (
    source_airport_id, source_ident, iata_code, name, airport_type,
    country_name, iso_country, iso_region, scheduled_service,
    latitude_deg, longitude_deg, display_priority, source_type
) values
    (900000001, 'LP-TEST-ALPHA', 'QZX', 'Lily Pad Test Alpha', 'large_airport',
     'United States', 'US', 'US-AK', true, 65.0, -179.5, 100, 'large_airport'),
    (900000002, 'LP-TEST-BRAVO', 'QZY', 'Lily Pad Test Bravo', 'small_airport',
     'United States', 'US', 'US-AK', false, 64.0, 179.5, 10, 'small_airport');

insert into public.routes (origin_airport_id, destination_airport_id, display_order)
select origin.id, destination.id, 1
from public.airports as origin
cross join public.airports as destination
where origin.source_airport_id = 900000001
  and destination.source_airport_id = 900000002;

commit;
