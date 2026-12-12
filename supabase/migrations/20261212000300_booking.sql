-- Null means the date is bookable. This function is VOLATILE: after a writer
-- waits for the business lock it counts using a fresh READ COMMITTED snapshot.
create function slotly_private.day_error(shop public.businesses, wanted date, skip_id uuid)
returns text language plpgsql volatile set search_path = '' as $$
declare holiday text; first_day date := date_trunc('month',wanted::timestamp)::date;
begin
  if wanted is null or not isfinite(wanted) or wanted < (clock_timestamp() at time zone 'Asia/Kolkata')::date then
    return 'Choose today or a future date.';
  end if;
  select name into holiday from public.holidays where business_id=shop.id and day=wanted;
  if found then return 'Closed for '||holiday||'. Please pick another day.'; end if;
  if shop.hours->(extract(dow from wanted)::int)='null'::jsonb then return 'Closed on this day. Please choose another date.'; end if;
  if (shop.pro_until is null or shop.pro_until<=clock_timestamp()) and (
    select count(*) from public.bookings where business_id=shop.id and id is distinct from skip_id
      and day>=first_day and day<first_day+interval '1 month' and status not in ('cancelled','rejected')
  ) >= 30 then return 'This business has reached the 30-booking limit for this month. Try next month.'; end if;
  return null;
end $$;

-- All new reservations and moves take the same business lock before the
-- capacity check, including two distinct slots racing for the last free place.
create function slotly_private.check_reservation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare shop public.businesses; reason text; span jsonb; opens int;
begin
  select * into strict shop from public.businesses where id=new.business_id for update;
  reason := slotly_private.day_error(shop,new.day,new.id);
  if reason is not null then raise exception '%',reason; end if;
  span := shop.hours->(extract(dow from new.day)::int);
  opens := (span->>'open')::int;
  if new.start_minute<opens or (new.start_minute-opens)%30<>0 or new.start_minute+new.duration>(span->>'close')::int then
    raise exception 'That time is outside the available hours.';
  end if;
  if new.day+new.start_minute*interval '1 minute' <= clock_timestamp() at time zone 'Asia/Kolkata' then
    raise exception 'Choose a future time.';
  end if;
  if tg_op='INSERT' and new.reminder and not coalesce(shop.pro_until>clock_timestamp(),false) then
    raise exception 'Reminders require an active Pro plan.';
  end if;
  return new;
end $$;
create trigger slotly_validate_reservation before insert or update of day,start_minute,duration,business_id
  on public.bookings for each row execute function slotly_private.check_reservation();

-- Availability is a projection of free start times, never other users' visits.
-- A customer may omit only their own active booking, and only when moving it.
create function public.slotly_slots(p_business uuid,p_service uuid,p_day date,p_booking uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  shop public.businesses; actor uuid := auth.uid(); minutes int; span jsonb;
  wanted date; original_day date; original_start int; options int[]; reason text; initial_reason text;
begin
  if actor is not null then perform slotly_private.require_role('customer'); end if;
  select * into shop from public.businesses where id=p_business;
  if not found then raise exception 'Business not found.'; end if;
  if p_booking is not null then
    select b.duration,b.day,b.start_minute into minutes,original_day,original_start from public.bookings b
      where b.id=p_booking and b.customer_id=actor and b.business_id=shop.id and b.service_id=p_service and b.status in ('pending','confirmed');
  else
    select s.duration into minutes from public.services s where s.id=p_service and s.business_id=shop.id;
  end if;
  if minutes is null then raise exception 'Service or booking is no longer available.'; end if;
  if p_day is null or not isfinite(p_day) or p_day < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Choose today or a future date.';
  end if;
  for i in 0..61 loop
    wanted := p_day+i;
    reason := slotly_private.day_error(shop,wanted,p_booking);
    if reason is null then
      span := shop.hours->(extract(dow from wanted)::int);
      select array_agg(t order by t) into options
        from generate_series((span->>'open')::int,(span->>'close')::int-minutes,30) t
        where wanted+t*interval '1 minute' > clock_timestamp() at time zone 'Asia/Kolkata'
          and (p_booking is null or wanted<>original_day or t<>original_start)
          and not exists (select 1 from public.bookings v
            where (v.business_id=shop.id or v.customer_id=actor) and v.day=wanted and v.id is distinct from p_booking
              and v.status not in ('cancelled','rejected') and v.start_minute<t+minutes and t<v.start_minute+v.duration);
      if options is not null then
        if i=0 then return jsonb_build_object('slots',options); end if;
        return jsonb_build_object('slots','[]'::jsonb,'reason',initial_reason,'nextDay',wanted);
      end if;
    end if;
    if i=0 then initial_reason := coalesce(reason,'No free slots for this service on this day.'); end if;
  end loop;
  return jsonb_build_object('slots','[]'::jsonb,'reason',initial_reason);
end $$;

create function public.slotly_book(p_business uuid,p_service uuid,p_day date,p_start int,p_name text,p_phone text,
  p_expected_name text,p_expected_price int,p_expected_duration int,p_reminder boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := slotly_private.require_role('customer'); item public.services; reservation uuid;
begin
  perform from public.businesses where id=p_business for update;
  select * into item from public.services where id=p_service and business_id=p_business;
  if not found or item.name is distinct from p_expected_name or item.price is distinct from p_expected_price
    or item.duration is distinct from p_expected_duration then
    raise exception 'The service has changed. Please review the updated details.';
  end if;
  insert into public.bookings(customer_id,business_id,customer_name,phone,service_id,service_name,price,duration,day,start_minute,reminder)
    values(actor,p_business,trim(p_name),p_phone,item.id,item.name,item.price,item.duration,p_day,p_start,p_reminder)
    returning id into reservation;
  return reservation;
end $$;

-- Explicit state transitions, not general-purpose UPDATE access. An approval
-- also checks the slot the owner saw, in case it was just rescheduled.
-- Return the committed payment state: a concurrent capture may have changed it
-- since the caller opened the cancellation or rejection dialog.
create function public.slotly_booking_action(p_booking uuid,p_action text,p_day date default null,
  p_start int default null,p_enabled boolean default null,p_rating int default null)
returns text language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); v public.bookings; is_owner boolean; future boolean; active boolean;
begin
  select b.* into v from public.bookings b where b.id=p_booking and (b.customer_id=actor or exists
    (select 1 from public.businesses where id=b.business_id and owner_id=actor)) for update;
  if not found then raise exception 'Booking not found.'; end if;
  is_owner := actor<>v.customer_id;
  active := v.status in ('pending','confirmed');
  future := v.day+v.start_minute*interval '1 minute' > clock_timestamp() at time zone 'Asia/Kolkata';
  if is_owner and (p_day is distinct from v.day or p_start is distinct from v.start_minute) then
    raise exception 'The appointment has changed. Please review the updated time.';
  end if;
  if not is_owner and p_action='reschedule' and active and future then
    if v.day=p_day and v.start_minute=p_start then raise exception 'Choose a different time.'; end if;
    update public.bookings set day=p_day,start_minute=p_start,status='pending' where id=v.id;
  elsif not is_owner and p_action='reminder' and active and future and p_enabled is not null then
    if p_enabled and not exists (select from public.businesses where id=v.business_id and pro_until>now()) then
      raise exception 'Reminders require an active Pro plan.';
    end if;
    update public.bookings set reminder=p_enabled where id=v.id;
  elsif not is_owner and p_action='rate' and v.status='completed' and p_rating between 1 and 5 then
    update public.bookings set rating=p_rating where id=v.id;
  elsif (not is_owner and p_action='cancelled' and active and future) or
        (is_owner and p_action='rejected' and v.status='pending') then
    update public.bookings set status=p_action, reminder=false,
      payment=case when payment='paid' then 'refund_pending' else payment end where id=v.id
      returning payment into v.payment;
  elsif is_owner and p_action='confirmed' and v.status='pending' and future then
    update public.bookings set status='confirmed' where id=v.id;
  elsif is_owner and p_action='completed' and v.status='confirmed' and v.day<=(now() at time zone 'Asia/Kolkata')::date then
    update public.bookings set status='completed' where id=v.id;
  else raise exception 'This change is no longer available for this booking.';
  end if;
  return v.payment;
end $$;

revoke execute on all functions in schema slotly_private from public,anon,authenticated;
revoke execute on function public.slotly_slots(uuid,uuid,date,uuid) from public,anon,authenticated;
grant execute on function public.slotly_slots(uuid,uuid,date,uuid) to anon,authenticated;
revoke execute on function public.slotly_book(uuid,uuid,date,int,text,text,text,int,int,boolean),
  public.slotly_booking_action(uuid,text,date,int,boolean,int) from public,anon,authenticated;
grant execute on function public.slotly_book(uuid,uuid,date,int,text,text,text,int,int,boolean),
  public.slotly_booking_action(uuid,text,date,int,boolean,int) to authenticated;
