-- Local development seed (run by `supabase db reset`).
-- Tulsi's ranges are the ones PLAN.md section 6.7 uses; /api/species replaces cached rows with
-- Open Plantbook data once it is configured (Phase 4).
insert into public.species_profiles (pid, display_name, min_soil_moist, max_soil_moist, min_light_lux, max_light_lux, min_temp, max_temp, min_env_humid, max_env_humid)
values ('ocimum tenuiflorum', 'Tulsi (holy basil)', 30, 55, 2500, 9000, 18, 35, 40, 80)
on conflict (pid) do nothing;
