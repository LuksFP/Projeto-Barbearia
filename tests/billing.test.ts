import { test } from 'node:test'
import assert from 'node:assert/strict'
import { billingProvider } from '../src/lib/billing'

const none = { hasStripeSubscription: false, hasMpSubscription: false, planStatus: 'trial' as const }

test('assinatura viva no Mercado Pago fica nele mesmo com a chave no Stripe', () => {
  for (const planStatus of ['active', 'past_due', 'cancelling'] as const) {
    assert.equal(billingProvider({ ...none, hasMpSubscription: true, planStatus }, 'stripe'), 'mp')
  }
})
test('assinatura viva no Stripe fica nele mesmo com a chave ligada', () =>
  assert.equal(billingProvider({ ...none, hasStripeSubscription: true, planStatus: 'active' }, 'mp'), 'stripe'))
test('sem assinatura viva segue a chave', () => {
  assert.equal(billingProvider(none, 'mp'), 'mp')
  assert.equal(billingProvider(none, undefined), 'stripe')
  assert.equal(billingProvider(none, 'stripe'), 'stripe')
  assert.equal(billingProvider({ ...none, hasStripeSubscription: true, planStatus: 'cancelled' }, 'mp'), 'mp')
  assert.equal(billingProvider({ ...none, hasMpSubscription: true, planStatus: 'cancelled' }, 'stripe'), 'stripe')
})
