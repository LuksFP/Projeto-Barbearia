import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asEmail, buildPayment, chargeLimits, ipLimit, mpFeeOf, parseCard, previousCharge } from '../supabase/functions/_shared/inline-pay'

const base = { amount: 40, fee: 0.6, paymentId: 'p1', description: 'Pomada', notificationUrl: 'https://x/wh', email: 'a@b.com' }
const card = { token: 'tok_12345678', paymentMethodId: 'visa', installments: 2, issuerId: '25', docType: 'CPF', docNumber: '12345678909' }

test('cobrança anterior: o que fazer antes de abrir outra', () => {
  assert.equal(previousCharge('approved'), 'paid')
  assert.equal(previousCharge('pending'), 'cancel')
  assert.equal(previousCharge('in_process'), 'block')
  assert.equal(previousCharge('authorized'), 'block')
  assert.equal(previousCharge('qualquer-coisa-nova'), 'block')
  assert.equal(previousCharge('rejected'), 'free')
  assert.equal(previousCharge('cancelled'), 'free')
})
test('Pix leva valor do servidor, comissão e vencimento', () => {
  const p = buildPayment({ ...base, card: null, expiresAt: '2026-12-01T12:00:00.000-03:00' })
  assert.equal(p.payment_method_id, 'pix')
  assert.equal(p.transaction_amount, 40)
  assert.equal(p.application_fee, 0.6)
  assert.equal(p.external_reference, 'p1')
  assert.equal(p.date_of_expiration, '2026-12-01T12:00:00.000-03:00')
})
test('cartão leva o token e nunca vence como Pix', () => {
  const p = buildPayment({ ...base, card: parseCard(card), expiresAt: 'x' })
  assert.equal(p.token, 'tok_12345678')
  assert.equal(p.installments, 2)
  assert.equal(p.application_fee, 0.6)
  assert.equal(p.date_of_expiration, undefined)
})
test('cartão inválido é recusado; parcelas ficam entre 1 e 3', () => {
  assert.equal(parseCard({ ...card, token: '' }), null)
  assert.equal(parseCard({ ...card, paymentMethodId: 'pix' }), null)
  assert.equal(parseCard(null), null)
  assert.equal(parseCard({ ...card, installments: 12 })?.installments, 3)
  assert.equal(parseCard({ ...card, installments: 0 })?.installments, 1)
})
test('e-mail', () => {
  assert.equal(asEmail(' a@b.com '), 'a@b.com')
  assert.equal(asEmail('a@b'), null)
  assert.equal(asEmail(5), null)
})

test('taxa do MP: soma o que sai da barbearia, sem a comissão da plataforma', () => {
  assert.equal(mpFeeOf([
    { type: 'mercadopago_fee', amount: 0.4, fee_payer: 'collector' },
    { type: 'application_fee', amount: 0.6, fee_payer: 'collector' },
    { type: 'financing_fee', amount: 3, fee_payer: 'payer' },
  ]), 0.4)
  assert.equal(mpFeeOf(undefined), null)
  assert.equal(mpFeeOf([]), null)
})

test('limite de tentativas: cartão é o mais apertado', () => {
  const por = (s: 'config' | 'pix' | 'card') => ipLimit(s, '1.2.3.4').max
  assert.ok(por('card') < por('pix') && por('pix') < por('config'))
  assert.equal(ipLimit('card', '1.2.3.4').key, 'pay-card-ip:1.2.3.4')
})

test('limite de tentativas: conta por horário, por pedido e por barbearia', () => {
  const l = chargeLimits('card', { barbershopId: 'bs', appointmentId: 'a1', orderId: 'o1' })
  assert.deepEqual(l.map(x => x.key), ['pay-card-alvo:a1', 'pay-card-alvo:o1', 'pay-card-loja:bs'])
  // a barbearia vem por último: pedido estourado não gasta a cota dela
  assert.ok(l[0].max < l[2].max)
  assert.ok(l.every(x => x.windowSec === 3600))
  assert.deepEqual(chargeLimits('pix', { barbershopId: 'bs', appointmentId: null, orderId: 'o1' }).map(x => x.key),
    ['pay-pix-alvo:o1', 'pay-pix-loja:bs'])
})
