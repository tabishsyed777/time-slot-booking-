import { billingConfig } from '../_shared/config.ts'
import { billingHandler } from '../_shared/billing.ts'

Deno.serve(billingHandler(billingConfig(), 'checkout'))
