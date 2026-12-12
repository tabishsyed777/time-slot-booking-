-- Only the Edge Functions' service role can call these. They persist an
-- already-verified Razorpay charge and the resulting entitlement atomically.
create function public.slotly_record_charge(p_link text,p_payment text,p_amount int,p_currency text,p_until timestamptz)
returns text language plpgsql security definer set search_path = '' as $$
declare link public.billing_links; result text;
begin
  select * into strict link from public.billing_links where id=p_link for update;
  if p_amount is distinct from link.amount or p_currency is distinct from 'INR' then raise exception 'Unexpected payment amount.'; end if;
  if exists (select from public.billing_payments where id=p_payment and link_id=link.id) then
    if link.booking_id is null then return 'recorded'; end if;
    return (select payment from public.bookings where id=link.booking_id);
  end if;
  if link.booking_id is null then
    if p_amount<>29900 or p_until is null or p_until<=now() or p_until>now()+interval '32 days' then
      raise exception 'Invalid paid period.';
    end if;
    -- Absolute end of the paid provider cycle, never add time on a replay.
    update public.businesses set pro_until=greatest(pro_until,p_until)
      where id=link.business_id and owner_id=link.payer_id;
    if not found then raise exception 'Invalid subscription.'; end if;
    result := 'active';
  else
    if p_until is not null then raise exception 'Not a subscription.'; end if;
    update public.bookings set payment=case when status in ('cancelled','rejected') then 'refund_pending' else 'paid' end
      where id=link.booking_id and customer_id=link.payer_id and business_id=link.business_id
        and price*100=p_amount and payment='venue' returning payment into result;
    if not found then raise exception 'Invalid booking payment.'; end if;
  end if;
  insert into public.billing_payments(id,link_id,amount,paid_through) values(p_payment,link.id,p_amount,p_until);
  return result;
end $$;

create function public.slotly_record_refund(p_payment text) returns void
language sql security definer set search_path = '' as $$
  update public.bookings b set payment='refunded'
    from public.billing_links l join public.billing_payments p on p.link_id=l.id
    where p.id=p_payment and b.id=l.booking_id and b.payment in ('paid','refund_pending')
$$;

revoke execute on function public.slotly_record_charge(text,text,int,text,timestamptz),public.slotly_record_refund(text)
  from public,anon,authenticated;
grant execute on function public.slotly_record_charge(text,text,int,text,timestamptz),public.slotly_record_refund(text)
  to service_role;
