-- Sound packs: the Cartoon pack, an account setting for which pack plays, and a hidden shop listing.
alter table public.profiles add column if not exists equipped_sound text;

-- active = false keeps it out of the shop (and unbuyable) until sound packs go public.
insert into public.shop_items (id, type, name, description, price, active, sort, data) values
  ('sound_cartoon', 'sound_pack', 'Cartoon', 'Boings, slide whistles and honks.', 250, false, 60, '{"key":"cartoon"}')
on conflict (id) do update set type = excluded.type, name = excluded.name, description = excluded.description, data = excluded.data;

create or replace function public.equip_item(p_user uuid, p_type text, p_item text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare shop_type text := case p_type when 'sound' then 'sound_pack' else p_type end;
begin
  if p_type not in ('theme', 'flair', 'sound') then return jsonb_build_object('status', 'invalid'); end if;
  if p_item is not null and not exists (
    select 1 from public.owned_items o join public.shop_items s on s.id = o.item_id
    where o.user_id = p_user and o.item_id = p_item and s.type = shop_type) then
    return jsonb_build_object('status', 'not_owned');
  end if;
  if p_type = 'theme' then update public.profiles set equipped_theme = p_item where id = p_user;
  elsif p_type = 'flair' then update public.profiles set equipped_flair = p_item where id = p_user;
  else update public.profiles set equipped_sound = p_item where id = p_user; end if;
  return jsonb_build_object('status', 'ok');
end $$;
revoke all on function public.equip_item(uuid, text, text) from public, anon, authenticated;
grant execute on function public.equip_item(uuid, text, text) to service_role;

-- Testing account: Cartoon given free (no tokens spent) and switched on.
insert into public.owned_items (user_id, item_id)
  select id, 'sound_cartoon' from public.profiles where lower(username) = 'bigtone'
on conflict do nothing;
update public.profiles set equipped_sound = 'sound_cartoon' where lower(username) = 'bigtone';
