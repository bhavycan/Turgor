-- Private Storage bucket for leaf scan photos (PLAN.md 6.6). Each user's photos live under a folder
-- named after their user id, and only they can read or write it. Skipped where Storage isn't installed.
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    insert into storage.buckets (id, name, public) values ('leaf-scans', 'leaf-scans', false) on conflict (id) do nothing;

    execute $p$
      create policy leaf_scans_own_folder on storage.objects for all to authenticated
        using (bucket_id = 'leaf-scans' and (storage.foldername(name))[1] = auth.uid()::text)
        with check (bucket_id = 'leaf-scans' and (storage.foldername(name))[1] = auth.uid()::text)
    $p$;
  end if;
end $$;
