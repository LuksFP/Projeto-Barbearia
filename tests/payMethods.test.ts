import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asPayMethod, excludedTypes } from '../supabase/functions/_shared/pay-methods'

const ids = (m: 'pix' | 'card' | null) => excludedTypes(m).map(x => x.id)

test('Pix tira cartões e boleto, mantém transferência', () => {
  assert.ok(['credit_card', 'debit_card', 'prepaid_card', 'ticket'].every(t => ids('pix').includes(t)))
  assert.ok(!ids('pix').includes('bank_transfer'))
})
test('cartão de crédito tira Pix, débito e boleto', () => {
  assert.ok(['bank_transfer', 'debit_card', 'prepaid_card', 'ticket'].every(t => ids('card').includes(t)))
  assert.ok(!ids('card').includes('credit_card'))
})
test('sem escolha (site antigo em aba aberta) só tira boleto', () => {
  assert.deepEqual(ids(null), ['ticket'])
})
test('valor desconhecido vira sem escolha', () => {
  assert.equal(asPayMethod('boleto'), null)
  assert.equal(asPayMethod('card'), 'card')
})
