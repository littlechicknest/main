-- Camera rest times (client request 2026-12-20): at set times every day a camera's video is replaced by a picture, words and a countdown.
-- breaks = [{ on, from: 'HH:MM', to: 'HH:MM', title, text, image, timer }], times in UTC. Edited in the website admin under Cameras > Timer.
alter table public.web_cams add column if not exists breaks jsonb not null default '[]'::jsonb;
alter table public.web_cams drop constraint if exists web_cams_breaks_check;
alter table public.web_cams add constraint web_cams_breaks_check check (
  jsonb_typeof(breaks) = 'array' and jsonb_array_length(breaks) <= 10 and length(breaks::text) <= 20000
  and jsonb_array_length(breaks) = jsonb_array_length(jsonb_path_query_array(breaks,
    '$[*] ? (@.from like_regex "^([01][0-9]|2[0-3]):[0-5][0-9]$" && @.to like_regex "^([01][0-9]|2[0-3]):[0-5][0-9]$" && @.from != @.to)')));

-- The website asks by camera slug, or by a video id it already has (home page). A camera link is never sent back,
-- so this gives nothing away about Premium cameras. "now" is the server's clock: a wrong clock on a phone does not matter.
create or replace function public.web_cam_breaks(p_keys text[]) returns jsonb
language sql stable security definer set search_path to ''
as $$
  select jsonb_build_object('now', now(), 'cams', coalesce((
    select jsonb_object_agg(k.key, c.breaks)
    from (select distinct u.key from unnest(p_keys[1:50]) u(key) where u.key <> '') k
    cross join lateral (
      select w.breaks from public.web_cams w
      where w.active and (w.slug = k.key or w.youtube_id = k.key)
      order by w.sort, w.id limit 1) c
  ), '{}'::jsonb))
$$;
revoke all on function public.web_cam_breaks(text[]) from public;
grant execute on function public.web_cam_breaks(text[]) to anon, authenticated, service_role;
