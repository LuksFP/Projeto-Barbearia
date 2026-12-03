import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PLAN_PRICES, decide, canSubscribe, planChange, cancelPatch, toAccount, toRow,
  type Account, type MpEvent,
} from '../supabase/functions/_shared/subscription'

const now = new Date('2026-12-10T12:00:00Z')

const active: Account = {
  plan: 'pro', status: 'active', preapprovalId: 'A', pendingPlan: null,
  paidAt: '2026-12-01T00:00:00Z', cancelAt: null, pastDueSince: null, stripeSubscriptionId: null,
  trialEndsAt: null, authorizedAt: null,
}
const trial: Account = { ...active, plan: null, status: 'trial', preapprovalId: null, paidAt: null }
const attempt: Account = { ...trial, preapprovalId: 'A', pendingPlan: 'pro' }

const charge = (over: Partial<Extract<MpEvent, { kind: 'charge' }>> = {}): MpEvent => ({
  kind: 'charge', preapprovalId: 'A', result: 'approved', amount: 59.9, date: '2026-12-05T00:00:00Z', ...over,
})
const pre = (status: 'pending' | 'authorized' | 'paused' | 'cancelled', over: { preapprovalId?: string; nextPaymentDate?: string | null } = {}): MpEvent => ({
  kind: 'preapproval', preapprovalId: 'A', status, nextPaymentDate: null, ...over,
})
function updated(a: Account, e: MpEvent) {
  const d = decide(a, e, now)
  assert.equal(d.action, 'update', JSON.stringify(d))
  return d as Extract<typeof d, { action: 'update' }>
}
const ignored = (a: Account, e: MpEvent) => assert.equal(decide(a, e, now).action, 'ignore')

test('preços do servidor', () => assert.deepEqual(PLAN_PRICES, { basic: 19.9, pro: 59.9, premium: 79.9 }))

test('primeira cobrança aprovada libera o plano e manda boas-vindas', () => {
  const d = updated(attempt, charge())
  assert.deepEqual(d.patch, { plan: 'pro', pendingPlan: null, status: 'active', paidAt: '2026-12-05T00:00:00Z', cancelAt: null, pastDueSince: null })
  assert.equal(d.email, 'welcome')
})
test('renovação aprovada não repete boas-vindas', () => assert.equal(updated(active, charge()).email, undefined))
test('aprovação depois de atraso volta a ativa sem boas-vindas', () => {
  const d = updated({ ...active, status: 'past_due', pastDueSince: '2026-12-02T00:00:00Z' }, charge())
  assert.equal(d.patch.status, 'active'); assert.equal(d.patch.pastDueSince, null); assert.equal(d.email, undefined)
})
test('valor diferente do plano não libera', () => ignored(attempt, charge({ amount: 19.9 })))
test('cobrança repetida ou mais antiga que a última é ignorada', () => {
  ignored(active, charge({ date: '2026-12-01T00:00:00Z' }))
  ignored(active, charge({ date: '2026-11-01T00:00:00Z' }))
})
test('data com fuso diferente é comparada pelo instante', () => ignored(active, charge({ date: '2026-11-30T20:00:00-04:00' })))
test('downgrade só vale quando a cobrança menor é aprovada', () => {
  const a: Account = { ...active, pendingPlan: 'basic' }
  assert.equal(updated(a, charge()).patch.plan, 'pro')
  assert.equal(updated(a, charge({ amount: 19.9 })).patch.plan, 'basic')
})
test('resultado intermediário não muda nada', () => ignored(attempt, charge({ result: 'other' })))

test('recusa em conta ativa abre atraso e avisa', () => {
  const d = updated(active, charge({ result: 'rejected' }))
  assert.deepEqual(d.patch, { status: 'past_due', pastDueSince: '2026-12-05T00:00:00Z' })
  assert.equal(d.email, 'payment_failed')
})
test('segunda recusa não reinicia a carência', () =>
  ignored({ ...active, status: 'past_due', pastDueSince: '2026-12-02T00:00:00Z' }, charge({ result: 'rejected' })))
test('recusa na primeira cobrança não mexe no teste grátis', () => ignored(attempt, charge({ result: 'rejected' })))
test('recusa antiga depois de aprovação não derruba', () =>
  ignored({ ...active, paidAt: '2026-12-05T00:00:00Z' }, charge({ result: 'rejected', date: '2026-12-01T00:00:00Z' })))
test('cancelada não reativa com cobrança', () => {
  ignored({ ...active, status: 'cancelling', cancelAt: '2027-01-05T00:00:00Z' }, charge())
  ignored({ ...active, status: 'cancelled' }, charge())
})
test('reassinatura reativa mesmo depois do cron', () => {
  const d = updated({ ...active, status: 'cancelled', preapprovalId: 'B', pendingPlan: 'pro', paidAt: null },
    charge({ preapprovalId: 'B', date: '2027-01-05T01:00:00Z' }))
  assert.equal(d.patch.status, 'active'); assert.equal(d.email, 'welcome')
})

test('assinatura antiga autorizada é cancelada', () =>
  assert.deepEqual(decide(active, pre('authorized', { preapprovalId: 'VELHA' }), now), { action: 'cancel_remote', preapprovalId: 'VELHA' }))
test('outros avisos de assinatura antiga são ignorados', () => {
  ignored(active, pre('cancelled', { preapprovalId: 'VELHA' }))
  assert.deepEqual(decide(active, charge({ preapprovalId: 'VELHA' }), now), { action: 'ignore', reason: 'cobrança de assinatura antiga' })
})
test('pendente e pausada da atual não mudam nada', () => {
  for (const s of ['pending', 'paused'] as const) ignored(attempt, pre(s))
})
test('tentativa nunca paga cancelada só solta o vínculo', () =>
  assert.deepEqual(updated(attempt, pre('cancelled')).patch, { pendingPlan: null, preapprovalId: null, authorizedAt: null }))
test('MP cancela conta atrasada', () => {
  const d = updated({ ...active, status: 'past_due' }, pre('cancelled'))
  assert.deepEqual(d.patch, { status: 'cancelled', cancelAt: null, pendingPlan: null })
  assert.equal(d.email, 'cancellation')
})
test('cancelamento feito no MP mantém o acesso até a próxima cobrança', () => {
  const d = updated(active, pre('cancelled', { nextPaymentDate: '2027-01-01T00:00:00Z' }))
  assert.equal(d.patch.status, 'cancelling'); assert.equal(d.patch.cancelAt, '2027-01-01T00:00:00Z')
  assert.equal(d.email, 'cancellation')
})
test('cancelamento já registrado não repete', () => {
  ignored({ ...active, status: 'cancelling' }, pre('cancelled'))
  ignored({ ...active, status: 'cancelled' }, pre('cancelled'))
})

test('cancelPatch sem data usa um mês depois do último pagamento', () =>
  assert.deepEqual(cancelPatch(active, null, now), { status: 'cancelling', cancelAt: '2027-01-01T00:00:00.000Z', pendingPlan: null }))
test('cancelPatch com período já vencido encerra', () =>
  assert.deepEqual(cancelPatch({ ...active, paidAt: '2026-10-01T00:00:00Z' }, '2026-11-01T00:00:00Z', now), { status: 'cancelled', cancelAt: null, pendingPlan: null }))
test('cancelPatch de reassinatura pendente mantém o fim do acesso', () =>
  assert.deepEqual(cancelPatch({ ...active, status: 'cancelling', cancelAt: '2027-01-05T00:00:00Z', preapprovalId: 'B', pendingPlan: 'pro', paidAt: null }, null, now),
    { pendingPlan: null, preapprovalId: null, authorizedAt: null }))

test('teste grátis pode assinar', () =>
  assert.deepEqual(canSubscribe(trial, null), { ok: true, cancelPrevious: false, startDate: null }))
test('tentativa pendente anterior é cancelada', () =>
  assert.deepEqual(canSubscribe(attempt, 'pending'), { ok: true, cancelPrevious: true, startDate: null }))
test('assinar de novo durante o processamento é recusado', () => assert.equal(canSubscribe(attempt, 'authorized').ok, false))
test('assinatura viva no MP ou no Stripe é recusada', () => {
  assert.equal(canSubscribe(active, 'authorized').ok, false)
  assert.equal(canSubscribe({ ...active, status: 'past_due' }, 'authorized').ok, false)
  assert.equal(canSubscribe({ ...trial, status: 'active', stripeSubscriptionId: 'sub_1' }, null).ok, false)
})
test('quem volta durante o cancelamento só paga no fim do acesso', () =>
  assert.deepEqual(canSubscribe({ ...active, status: 'cancelling', cancelAt: '2027-01-05T00:00:00Z' }, 'cancelled', now),
    { ok: true, cancelPrevious: false, startDate: '2027-01-05T00:00:00Z' }))
test('fim de acesso já passado cobra na hora', () =>
  assert.deepEqual(canSubscribe({ ...active, status: 'cancelling', cancelAt: '2026-12-09T00:00:00Z' }, 'cancelled', now),
    { ok: true, cancelPrevious: false, startDate: null }))

test('subir fica agendado até a cobrança com o valor novo', () =>
  assert.deepEqual(planChange(active, 'premium'), { ok: true, amount: 79.9, patch: { pendingPlan: 'premium' } }))
test('descer fica agendado', () =>
  assert.deepEqual(planChange(active, 'basic'), { ok: true, amount: 19.9, patch: { pendingPlan: 'basic' } }))
test('escolher o plano atual desfaz a troca agendada', () =>
  assert.deepEqual(planChange({ ...active, pendingPlan: 'basic' }, 'pro'), { ok: true, amount: 59.9, patch: { pendingPlan: null } }))
test('escolher de novo o plano já agendado é recusado', () =>
  assert.equal(planChange({ ...active, pendingPlan: 'premium' }, 'premium').ok, false))
test('furo fechado: subir e descer todo mês não dá Premium pelo preço do Básico', () => {
  const basic: Account = { ...active, plan: 'basic' }
  const up = planChange(basic, 'premium')
  assert.ok(up.ok)
  const afterUp: Account = { ...basic, ...up.patch }
  assert.equal(afterUp.plan, 'basic')                       // nada liberado sem pagar
  const down = planChange(afterUp, 'basic')
  assert.ok(down.ok)
  const afterDown: Account = { ...afterUp, ...down.patch }
  const d = updated(afterDown, charge({ amount: 19.9, date: '2027-01-01T00:00:00Z' }))
  assert.equal(d.patch.plan, 'basic')
})
test('subida vale quando a cobrança maior é aprovada', () => {
  const d = updated({ ...active, pendingPlan: 'premium' }, charge({ amount: 79.9 }))
  assert.equal(d.patch.plan, 'premium'); assert.equal(d.patch.pendingPlan, null)
})
test('cobrança no valor antigo mantém o plano pago e a troca agendada', () => {
  const d = updated({ ...active, pendingPlan: 'premium' }, charge({ amount: 59.9 }))
  assert.equal(d.patch.plan, 'pro'); assert.equal('pendingPlan' in d.patch, false)
})
test('cancelar desfaz a troca agendada e mantém o plano pago', () => {
  const p = cancelPatch({ ...active, pendingPlan: 'premium' }, '2027-01-01T00:00:00Z', now)
  assert.equal(p.pendingPlan, null); assert.equal('plan' in p, false)
})
test('trocar exige assinatura ativa e já paga', () => {
  assert.equal(planChange(active, 'pro').ok, false)
  assert.equal(planChange({ ...active, paidAt: null }, 'premium').ok, false)
  assert.equal(planChange({ ...active, status: 'past_due' }, 'premium').ok, false)
  assert.equal(planChange({ ...active, preapprovalId: null }, 'premium').ok, false)
})

test('linha do banco vira conta e o patch volta só com o que mudou', () => {
  const row = { plan: 'pro', plan_status: 'active', mp_preapproval_id: 'A', mp_pending_plan: null, mp_paid_at: '2026-12-01T00:00:00Z', cancel_at: null, past_due_since: null, stripe_subscription_id: null }
  assert.deepEqual(toAccount(row), active)
  assert.deepEqual(toRow({ preapprovalId: 'A' }), { mp_preapproval_id: 'A' })
  assert.deepEqual(toRow({ status: 'cancelled', cancelAt: null }), { plan_status: 'cancelled', cancel_at: null })
})

// Teste grátis: quem assina no meio do teste só paga quando ele acaba.
const inTrial: Account = { ...trial, trialEndsAt: '2026-12-14T12:00:00Z' }
test('assinar no teste agenda a primeira cobrança pro fim do teste', () =>
  assert.deepEqual(canSubscribe(inTrial, null, now), { ok: true, cancelPrevious: false, startDate: '2026-12-14T12:00:00Z' }))
test('teste acabando em menos de 1 hora cobra na hora', () =>
  assert.deepEqual(canSubscribe({ ...inTrial, trialEndsAt: '2026-12-10T12:30:00Z' }, null, now), { ok: true, cancelPrevious: false, startDate: null }))
test('teste já vencido cobra na hora', () =>
  assert.equal(canSubscribe({ ...inTrial, trialEndsAt: '2026-12-09T00:00:00Z' }, null, now).ok && canSubscribe({ ...inTrial, trialEndsAt: '2026-12-09T00:00:00Z' }, null, now).startDate, null))
test('autorizada no teste não deixa assinar de novo e explica', () => {
  const r = canSubscribe({ ...inTrial, preapprovalId: 'A', pendingPlan: 'pro' }, 'authorized', now)
  assert.equal(r.ok, false)
  assert.match((r as { reason: string }).reason, /teste grátis acabar/)
})
test('autorização da primeira assinatura guarda a data', () =>
  assert.deepEqual(updated({ ...attempt, trialEndsAt: inTrial.trialEndsAt }, pre('authorized')).patch, { authorizedAt: now.toISOString() }))
test('autorização repetida ou de quem já pagou não muda nada', () => {
  ignored({ ...attempt, authorizedAt: '2026-12-09T00:00:00Z' }, pre('authorized'))
  ignored(active, pre('authorized'))
})
test('cobrança aprovada no fim do teste libera o plano', () => {
  const d = updated({ ...attempt, trialEndsAt: inTrial.trialEndsAt, authorizedAt: '2026-12-09T00:00:00Z' }, charge({ date: '2026-12-14T13:00:00Z' }))
  assert.equal(d.patch.status, 'active'); assert.equal(d.patch.plan, 'pro'); assert.equal(d.email, 'welcome')
})
test('cobrança aprovada depois do teste já vencido (conta cancelada pela rotina) libera', () => {
  const d = updated({ ...attempt, status: 'cancelled', authorizedAt: '2026-12-09T00:00:00Z' }, charge({ date: '2026-12-16T00:00:00Z' }))
  assert.equal(d.patch.status, 'active')
})
test('desistir antes da primeira cobrança apaga a autorização', () =>
  assert.deepEqual(cancelPatch({ ...attempt, authorizedAt: '2026-12-09T00:00:00Z' }, null, now), { pendingPlan: null, preapprovalId: null, authorizedAt: null }))
