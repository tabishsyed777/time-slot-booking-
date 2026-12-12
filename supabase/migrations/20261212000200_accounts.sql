create function slotly_private.require_role(wanted text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if not exists (select from public.profiles where id=actor and account_type=wanted) then
    raise exception 'This action requires a % account.', wanted using errcode='42501';
  end if;
  return actor;
end $$;

-- The client cannot nominate an owner or another business. Take a row lock
-- before changing services/hours so that checkouts see a consistent snapshot.
create function slotly_private.own_business() returns uuid
language plpgsql security definer set search_path = '' as $$
declare owner_uid uuid := slotly_private.require_role('owner'); shop uuid;
begin
  select id into shop from public.businesses where owner_id=owner_uid for update;
  if not found then raise exception 'Set up your business first.'; end if;
  return shop;
end $$;

create function public.slotly_open_business(p_name text,p_category text,p_area text,p_address text,p_cover text,
  p_service text,p_price int,p_duration int) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := slotly_private.require_role('owner'); shop uuid;
begin
  insert into public.businesses(owner_id,name,category,area,address,cover)
    values(actor,trim(p_name),p_category,trim(p_area),trim(p_address),p_cover) returning id into shop;
  insert into public.services(business_id,name,price,duration) values(shop,trim(p_service),p_price,p_duration);
end $$;

create function public.slotly_service(p_id uuid,p_name text,p_price int,p_duration int) returns void
language plpgsql security definer set search_path = '' as $$
declare shop uuid := slotly_private.own_business();
begin
  if p_id is null then
    insert into public.services(business_id,name,price,duration) values(shop,trim(p_name),p_price,p_duration);
  else
    update public.services set name=trim(p_name),price=p_price,duration=p_duration where id=p_id and business_id=shop;
    if not found then raise exception 'Service not found.'; end if;
  end if;
end $$;

create function public.slotly_delete_service(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare shop uuid := slotly_private.own_business();
begin
  if (select count(*) from public.services where business_id=shop) <= 1 then raise exception 'Keep at least one service.'; end if;
  delete from public.services where id=p_id and business_id=shop;
  if not found then raise exception 'Service not found.'; end if;
end $$;

create function public.slotly_hours(p_hours jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare shop uuid := slotly_private.own_business();
begin
  update public.businesses set hours=p_hours where id=shop;
end $$;

-- Pass a null new day to remove an existing holiday.
create function public.slotly_holiday(p_original date,p_day date,p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare shop uuid := slotly_private.own_business();
begin
  if p_original is not null then
    delete from public.holidays where business_id=shop and day=p_original;
    if not found then raise exception 'Holiday not found.'; end if;
  end if;
  if p_day is not null then
    if p_day < (now() at time zone 'Asia/Kolkata')::date then raise exception 'Choose today or a future date.'; end if;
    insert into public.holidays(business_id,day,name) values(shop,p_day,trim(p_name));
  end if;
end $$;

create function public.slotly_note(p_customer uuid,p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare shop uuid := slotly_private.own_business();
begin
  if not exists (select from public.businesses where id=shop and pro_until>now()) then raise exception 'Upgrade to Pro to save notes.'; end if;
  if not exists (select from public.bookings where business_id=shop and customer_id=p_customer) then raise exception 'Customer not found.'; end if;
  if trim(p_body)='' then
    delete from public.customer_notes where business_id=shop and customer_id=p_customer;
  else
    insert into public.customer_notes(business_id,customer_id,body) values(shop,p_customer,trim(p_body))
      on conflict (business_id,customer_id) do update set body=excluded.body;
  end if;
end $$;

create function public.slotly_favorite(p_business uuid,p_saved boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := slotly_private.require_role('customer');
begin
  if p_saved then
    insert into public.favorites(customer_id,business_id) values(actor,p_business) on conflict do nothing;
  else
    delete from public.favorites where customer_id=actor and business_id=p_business;
  end if;
end $$;

-- Whitelisted fields only. Public visitors and customers can see listings;
-- an owner session never receives a directory of other businesses. Notes,
-- plan expiry and renewal state are returned only to the matching owner.
create function public.slotly_directory() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',b.id, 'name',b.name, 'category',b.category, 'area',b.area, 'address',b.address, 'cover',b.cover,
    'hours', b.hours, 'pro', coalesce(b.pro_until>now(),false),
    'proUntil', case when b.owner_id=auth.uid() then b.pro_until end,
    'renewing', case when b.owner_id=auth.uid() then exists(
      select 1 from public.billing_links l where l.business_id=b.id and l.booking_id is null and not l.closed
    ) else false end,
    'rating',coalesce(r.rating,0),'reviews',r.reviews,
    'services', (select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'price',s.price,'duration',s.duration) order by s.created_at,s.id)
                 from public.services s where s.business_id=b.id),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('date',h.day,'name',h.name) order by h.day)
                 from public.holidays h where h.business_id=b.id and h.day >= (now() at time zone 'Asia/Kolkata')::date),'[]'),
    'notes',case when b.owner_id=auth.uid() and b.pro_until>now() then coalesce((
      select jsonb_object_agg(n.customer_id,n.body) from public.customer_notes n where n.business_id=b.id
    ),'{}') else '{}'::jsonb end
  ) order by b.created_at,b.id),'[]')
  from public.businesses b cross join lateral (
    select round(avg(rating),1) as rating, count(rating) as reviews from public.bookings where business_id=b.id
  ) r
  where auth.uid() is null or b.owner_id=auth.uid()
    or exists(select from public.profiles where id=auth.uid() and account_type='customer')
$$;

-- Invoker reads from profiles, favorites and bookings always run under RLS.
create function public.slotly_state() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare account text;
begin
  select account_type into account from public.profiles where id=auth.uid();
  if account is null then raise exception 'Account not found. Please sign in again.'; end if;
  return jsonb_build_object('role',account,'userId',auth.uid(),'businesses',public.slotly_directory(),
    'saved',coalesce((select jsonb_agg(business_id) from public.favorites),'[]'),
    'bookings',coalesce((select jsonb_agg(jsonb_build_object(
      'id',v.id,'customerId',v.customer_id,'businessId',v.business_id,'mine',v.customer_id=auth.uid(),
      'name',v.customer_name,'phone',v.phone,'date',v.day,'start',v.start_minute,'status',v.status,
      'payment',v.payment,'reminder',v.reminder,'rating',v.rating,
      'service',jsonb_build_object('id',v.service_id,'name',v.service_name,'duration',v.duration,'price',v.price)
    ) order by v.created_at,v.id) from public.bookings v),'[]'));
end $$;

revoke execute on all functions in schema slotly_private from public,anon,authenticated;
revoke execute on function public.slotly_directory() from public,anon,authenticated;
grant execute on function public.slotly_directory() to anon,authenticated;
revoke execute on function public.slotly_state(), public.slotly_open_business(text,text,text,text,text,text,int,int),
  public.slotly_service(uuid,text,int,int),public.slotly_delete_service(uuid),public.slotly_hours(jsonb),
  public.slotly_holiday(date,date,text),public.slotly_note(uuid,text),public.slotly_favorite(uuid,boolean) from public,anon,authenticated;
grant execute on function public.slotly_state(), public.slotly_open_business(text,text,text,text,text,text,int,int),
  public.slotly_service(uuid,text,int,int),public.slotly_delete_service(uuid),public.slotly_hours(jsonb),
  public.slotly_holiday(date,date,text),public.slotly_note(uuid,text),public.slotly_favorite(uuid,boolean) to authenticated;
