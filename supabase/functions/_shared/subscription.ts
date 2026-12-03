// Regras da assinatura do BarberPro no Mercado Pago. Sem Deno e sem rede: as
// Edge Functions buscam os dados, perguntam aqui o que fazer e gravam.
// Testes em tests/subscription.test.ts.

export type Plan = 'basic' | 'pro' | 'premium'
export type Status = 'pending' | 'active' | 'trial' | 'past_due' | 'cancelling' | 'cancelled'

export const PLAN_PRICES: Record<Plan, number> = { basic: 19.9, pro: 59.9, premium: 79.9 }
export const PLAN_NAMES: Record<Plan, string> = { basic: 'Básico', pro: 'Pro', premium: 'Premium' }
export const isPlan = (v: unknown): v is Plan => v === 'basic' || v === 'pro' || v === 'premium'

export interface Account {
  plan: Plan | null
  status: Status | null
  preapprovalId: string | null
  /** Plano que espera uma cobrança aprovada (assinatura nova ou descida). */
  pendingPlan: Plan | null
  /** Data da última cobrança aprovada da assinatura atual. */
  paidAt: string | null
  cancelAt: string | null
  pastDueSince: string | null
  stripeSubscriptionId: string | null
  /** Fim do teste grátis. Quem assina no teste só paga quando ele acaba. */
  trialEndsAt: string | null
  /** Quando o dono autorizou no Mercado Pago a assinatura atual (antes da 1ª cobrança). */
  authorizedAt: string | null
}

const COLUMNS: Record<keyof Account, string> = {
  plan: 'plan',
  status: 'plan_status',
  preapprovalId: 'mp_preapproval_id',
  pendingPlan: 'mp_pending_plan',
  paidAt: 'mp_paid_at',
  cancelAt: 'cancel_at',
  pastDueSince: 'past_due_since',
  stripeSubscriptionId: 'stripe_subscription_id',
  trialEndsAt: 'trial_ends_at',
  authorizedAt: 'mp_authorized_at',
}

export function toAccount(row: Record<string, unknown>): Account {
  const entries = Object.entries(COLUMNS).map(([key, column]) => [key, row[column] ?? null])
  return Object.fromEntries(entries) as Account
}

export function toRow(patch: Partial<Account>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(patch).map(([key, value]) => [COLUMNS[key as keyof Account], value]),
  )
}

export type MpEvent =
  | { kind: 'preapproval'; preapprovalId: string; status: 'pending' | 'authorized' | 'paused' | 'cancelled'; nextPaymentDate: string | null }
  | { kind: 'charge'; preapprovalId: string; result: 'approved' | 'rejected' | 'other'; amount: number; date: string }

export type Email = 'welcome' | 'payment_failed' | 'cancellation'

export type Decision =
  | { action: 'ignore'; reason: string }
  | { action: 'cancel_remote'; preapprovalId: string }
  | { action: 'update'; patch: Partial<Account>; email?: Email }

const ignore = (reason: string): Decision => ({ action: 'ignore', reason })
const neverPaid = (a: Account) => !a.paidAt && a.pendingPlan !== null

function addMonth(iso: string): Date {
  const d = new Date(iso)
  d.setUTCMonth(d.getUTCMonth() + 1)
  return d
}

export function cancelPatch(a: Account, nextPaymentDate: string | null, now: Date): Partial<Account> {
  if (neverPaid(a)) return { pendingPlan: null, preapprovalId: null, authorizedAt: null }
  const closed: Partial<Account> = { status: 'cancelled', cancelAt: null, pendingPlan: null }
  if (a.status !== 'active') return closed

  if (nextPaymentDate && Date.parse(nextPaymentDate) > now.getTime()) {
    return { status: 'cancelling', cancelAt: nextPaymentDate, pendingPlan: null }
  }
  const paidUntil = a.paidAt ? addMonth(a.paidAt) : null
  if (paidUntil && paidUntil > now) {
    return { status: 'cancelling', cancelAt: paidUntil.toISOString(), pendingPlan: null }
  }
  return closed
}

function decideCharge(a: Account, e: Extract<MpEvent, { kind: 'charge' }>): Decision {
  if (a.paidAt && Date.parse(e.date) <= Date.parse(a.paidAt)) return ignore('cobrança repetida ou antiga')

  if (e.result === 'rejected') {
    if (a.status !== 'active') return ignore('recusa fora de conta ativa')
    return { action: 'update', patch: { status: 'past_due', pastDueSince: e.date }, email: 'payment_failed' }
  }
  if (e.result !== 'approved') return ignore('cobrança sem resultado final')

  if ((a.status === 'cancelling' || a.status === 'cancelled') && !a.pendingPlan) {
    return ignore('assinatura já cancelada')
  }
  // A troca agendada só vale com a cobrança no valor dela. Cobrança no valor
  // do plano atual (já estava a caminho quando a troca foi feita) renova o
  // plano atual e deixa a troca para a próxima.
  const paid = (p: Plan | null): p is Plan => p !== null && Math.abs(e.amount - PLAN_PRICES[p]) <= 0.009
  const switching = paid(a.pendingPlan)
  if (!switching && !paid(a.plan)) return ignore('valor diferente do plano')

  const alreadySubscriber = a.status === 'active' || a.status === 'past_due'
  const base = { status: 'active' as const, paidAt: e.date, cancelAt: null, pastDueSince: null }
  return {
    action: 'update',
    patch: switching ? { plan: a.pendingPlan, pendingPlan: null, ...base } : { plan: a.plan, ...base },
    ...(alreadySubscriber ? {} : { email: 'welcome' as const }),
  }
}

export function decide(a: Account, e: MpEvent, now: Date): Decision {
  if (e.preapprovalId !== a.preapprovalId) {
    if (e.kind === 'preapproval' && e.status === 'authorized') {
      return { action: 'cancel_remote', preapprovalId: e.preapprovalId }
    }
    return ignore(e.kind === 'charge' && e.result === 'approved' ? 'cobrança de assinatura antiga' : 'assinatura antiga')
  }
  if (e.kind === 'charge') return decideCharge(a, e)
  // Autorizou no Mercado Pago. Quem está no teste só é cobrado quando ele acaba;
  // guardar a data deixa o acesso seguir até essa primeira cobrança chegar.
  if (e.status === 'authorized') {
    if (a.authorizedAt || !neverPaid(a)) return ignore('assinatura authorized')
    return { action: 'update', patch: { authorizedAt: now.toISOString() } }
  }
  if (e.status !== 'cancelled') return ignore(`assinatura ${e.status}`)

  if (neverPaid(a)) return { action: 'update', patch: cancelPatch(a, null, now) }
  if (a.status !== 'active' && a.status !== 'past_due') return ignore('cancelamento já registrado')
  return { action: 'update', patch: cancelPatch(a, e.nextPaymentDate, now), email: 'cancellation' }
}

/** Fim do teste, se ainda falta pelo menos 1 hora (o Mercado Pago pede data no futuro). */
export function trialStart(a: Account, now: Date): string | null {
  if (a.status !== 'trial' || !a.trialEndsAt) return null
  return Date.parse(a.trialEndsAt) - now.getTime() >= 3_600_000 ? a.trialEndsAt : null
}

const ALIVE_STRIPE: ReadonlyArray<Status | null> = ['active', 'past_due', 'cancelling']

export function canSubscribe(a: Account, remoteStatus: string | null, now: Date = new Date()):
  | { ok: true; cancelPrevious: boolean; startDate: string | null }
  | { ok: false; reason: string } {
  if (a.stripeSubscriptionId && ALIVE_STRIPE.includes(a.status)) {
    return { ok: false, reason: 'Você já tem uma assinatura. Troque de plano pela página Assinatura.' }
  }
  if (a.preapprovalId && (a.status === 'active' || a.status === 'past_due')) {
    return { ok: false, reason: 'Você já tem uma assinatura. Troque de plano pela página Assinatura.' }
  }
  const finishedByOwner = a.status === 'cancelling' && !a.pendingPlan
  const trialLeft = trialStart(a, now)
  if (remoteStatus === 'authorized' && !finishedByOwner) {
    return {
      ok: false,
      reason: trialLeft
        ? 'Sua assinatura já está feita. A primeira cobrança vem quando o teste grátis acabar.'
        : 'Seu pagamento está em processamento. Pode levar cerca de 1 hora.',
    }
  }
  const afterAccess = a.status === 'cancelling' && a.cancelAt && Date.parse(a.cancelAt) > now.getTime() ? a.cancelAt : null
  const startDate = afterAccess ?? trialLeft
  return { ok: true, cancelPrevious: remoteStatus === 'pending' || remoteStatus === 'paused', startDate }
}

// Toda troca (subir ou descer) fica agendada: o plano liberado é sempre o que
// já foi pago, e o novo entra quando a cobrança no valor dele for aprovada.
// Liberar a subida na hora deixava subir e descer antes da cobrança e usar o
// Premium pagando o Básico.
export function planChange(a: Account, to: Plan):
  | { ok: true; amount: number; patch: Partial<Account> }
  | { ok: false; reason: string } {
  if (a.status !== 'active' || !a.preapprovalId || !a.paidAt || !a.plan) {
    return { ok: false, reason: 'A troca de plano libera depois da primeira cobrança aprovada.' }
  }
  const amount = PLAN_PRICES[to]
  if (to === a.plan) {
    if (!a.pendingPlan) return { ok: false, reason: 'Você já está neste plano.' }
    return { ok: true, amount, patch: { pendingPlan: null } }
  }
  if (to === a.pendingPlan) return { ok: false, reason: 'Essa troca já está agendada.' }
  return { ok: true, amount, patch: { pendingPlan: to } }
}
