-- v3.6 (migration v36_revenue_parts; owner 3 Dec 2026): the one split of a revenue line and of a set
-- of lines. The SAME rows are in modules/revenue/tests/revenue.test.ts ("the one split"), so the SQL
-- and the app's mirror cannot drift apart. Immutable, empty search_path, no anon execute.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

-- p, a, held, c → on_hold, open (one line).
create temporary table parts_fx (p numeric, a numeric, held boolean, c numeric, on_hold numeric, open numeric);
insert into parts_fx values
  (1000,    400,    false, 100, 0,       500),
  (1000,    400,    true,  100, 500,     0),
  (1000,    1200,   false, 0,   0,       0),
  (1000,    1200,   true,  0,   0,       0),
  (0,       0,      false, 0,   0,       0),
  (1000.50, 0.25,   true,  0,   1000.25, 0),
  (500,     100,    false, 500, 0,       0),
  (500,     100,    true,  450, 0,       0);

-- Σp, Σa, Σh, Σc → open (a set of lines).
create temporary table open_fx (p numeric, a numeric, h numeric, c numeric, open numeric);
insert into open_fx values
  (760000.50, 410000.25, 45000, 15000, 290000.25),
  (100,       120,       10,    0,     0),
  (0,         0,         0,     0,     0);

select is_empty($$
  select * from parts_fx f
  where (app.revenue_parts(f.p, f.a, f.held, f.c)).on_hold <> f.on_hold
     or (app.revenue_parts(f.p, f.a, f.held, f.c)).open <> f.open
     or (app.revenue_parts(f.p, f.a, f.held, f.c)).closed_not_achieved <> f.c
$$, 'every fixture line splits as written');
select is_empty($$
  select * from open_fx f where app.revenue_open(f.p, f.a, f.h, f.c) <> f.open
$$, 'every fixture set of lines leaves the open part as written');
select is_empty($$
  select * from parts_fx f, lateral app.revenue_parts(f.p, f.a, f.held, f.c) x
  where f.a + x.on_hold + x.closed_not_achieved <= f.p
    and f.a + x.on_hold + x.closed_not_achieved + x.open <> f.p
$$, 'the parts add up to Potential whenever they fit inside it');
select is((app.revenue_parts(100, 20, true, null)).open, 0::numeric, 'a null closed part reads 0');

select ok((select bool_and(provolatile = 'i' and not prosecdef) from pg_proc
           where oid in ('app.revenue_open(numeric, numeric, numeric, numeric)'::regprocedure,
                         'app.revenue_parts(numeric, numeric, boolean, numeric)'::regprocedure)),
  'both immutable, security invoker');
select ok((select bool_and(proconfig @> array['search_path=""']) from pg_proc
           where oid in ('app.revenue_open(numeric, numeric, numeric, numeric)'::regprocedure,
                         'app.revenue_parts(numeric, numeric, boolean, numeric)'::regprocedure)),
  'both with an empty search_path');
select ok(not has_function_privilege('anon', 'app.revenue_parts(numeric, numeric, boolean, numeric)', 'execute')
      and not has_function_privilege('anon', 'app.revenue_open(numeric, numeric, numeric, numeric)', 'execute'),
  'anon may not call them');

select * from finish();
rollback;
