import type { SaasAccount } from '@/types/saas'

export type BillingProvider = 'stripe' | 'mp'

type BillingAccount = Pick<SaasAccount, 'hasStripeSubscription' | 'hasMpSubscription' | 'planStatus'>

const ALIVE = ['active', 'past_due', 'cancelling']

/**
 * Qual cobrança as telas usam. Quem já assina continua onde assina; os demais
 * seguem o Mercado Pago (VITE_SUBS_PROVIDER=stripe volta pro Stripe).
 */
export function billingProvider(account: BillingAccount, flag: string | undefined): BillingProvider {
  const alive = ALIVE.includes(account.planStatus ?? '')
  if (alive && account.hasMpSubscription) return 'mp'
  if (alive && account.hasStripeSubscription) return 'stripe'
  return flag === 'stripe' ? 'stripe' : 'mp'
}
