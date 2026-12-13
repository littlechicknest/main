-- One read policy per role on the website content tables (Supabase advisor 0006 "multiple permissive policies").
-- Access is unchanged: visitors read published rows; admins read everything and are the only ones who can write.
do $$
declare t text;
begin
  foreach t in array array['web_hens', 'web_chicks', 'web_stories', 'web_gallery'] loop
    execute format('drop policy if exists %I on public.%I', t || ': admin all', t);
    execute format('drop policy if exists %I on public.%I', t || ': public read', t);
    execute format('create policy %I on public.%I for select to anon using (published)', t || ': visitor read', t);
    execute format('create policy %I on public.%I for select to authenticated using (published or (select private.is_admin()))', t || ': read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.is_admin()))', t || ': admin insert', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))', t || ': admin update', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select private.is_admin()))', t || ': admin delete', t);
  end loop;
end $$;
