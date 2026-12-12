export function billingConfig() {
  return {
    url: Deno.env.get('SUPABASE_URL') ?? '',
    serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    keyId: Deno.env.get('RAZORPAY_KEY_ID') ?? '',
    secret: Deno.env.get('RAZORPAY_KEY_SECRET') ?? '',
    plan: Deno.env.get('RAZORPAY_PLAN_ID') ?? '',
    webhookSecret: Deno.env.get('RAZORPAY_WEBHOOK_SECRET') ?? '',
  }
}
