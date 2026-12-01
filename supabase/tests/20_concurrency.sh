#!/usr/bin/env bash
# 40 concurrent submissions from separate connections must produce 40 distinct, gap-free references.
set -euo pipefail
DB=${TEST_DB:-ehuduma_test}
for i in $(seq 1 40); do
  psql -qtAX -d "$DB" -c "set role anon; select set_config('request.headers', '{\"x-forwarded-for\":\"10.9.$i.1\"}', false);
    select public.submit_service_request('{\"name\":\"Load Test $i\",\"phone\":\"07$(printf '%08d' $i)\",\"category_id\":\"kra\",\"description\":\"Concurrent submission number $i\",\"consent\":true}') ->> 'ref'" >/dev/null &
done
wait
res=$(psql -qtAX -d "$DB" -c "
  select case when count(*) = 40 and count(distinct ref) = 40
               and max(right(ref,6)::int) - min(right(ref,6)::int) = 39
              then 'ok - 40 concurrent submissions produced 40 unique sequential references'
              else 'FAIL concurrency: ' || count(*) || ' rows, ' || count(distinct ref) || ' distinct' end
  from public.tickets where customer_name like 'Load Test %'")
echo "$res"; [[ "$res" == ok* ]]
