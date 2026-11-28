-- Plant doctor (PLAN.md Phase 7): a user may add their own questions; answers are written by the
-- server (service role), so users can never write an "assistant" message themselves.
create policy doctor_owner_ask on public.doctor_messages for insert to authenticated
  with check (public.owns_plant(plant_id) and role = 'user');
