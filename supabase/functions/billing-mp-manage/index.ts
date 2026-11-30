// Edge Function: billing-mp-manage
// No lugar do portal do Stripe. O Mercado Pago muda primeiro, o banco depois.
//
// Body: { action: 'change', plan } | { action: 'cancel' } → { success: true }
//       { action: 'card' } → { url }

import { corsHeaders, json, err } from '../_shared/supabase-admin.ts'
import { MpError } from '../_shared/mp.ts'
import { getPreapproval, ownAccount, updateIfSame, updatePreapproval } from '../_shared/mp-subs.ts'
import { cancelPatch, isPlan, PLAN_NAMES, PLAN_PRICES, planChange, toAccount, toRow } from '../_shared/subscription.ts'

const STALE = 'Sua assinatura mudou em outra aba. Atualize a página.'

const priceBody = (name: string, amount: number) => ({
  reason: `BarberPro ${name}`,
  auto_recurring: { transaction_amount: amount, currency_id: 'BRL' },
})

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders() })
  if (req.method !== 'POST') return err('Método não permitido', 405)

  const who = await ownAccount(req)
  if ('error' in who) return err(who.error, who.status)

  const body: unknown = await req.json().catch(() => null)
  const input = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  const { admin, row } = who
  const account = toAccount(row)
  const id = account.preapprovalId
  if (!id) return err('Nenhuma assinatura no Mercado Pago', 409)

  try {
    if (input.action === 'card') {
      const remote = await getPreapproval(id)
      if (remote.status === 'cancelled') return err('Essa assinatura já foi cancelada', 409)
      return json({ url: remote.init_point })
    }

    if (input.action === 'change') {
      if (!isPlan(input.plan)) return err('Plano inválido')
      const change = planChange(account, input.plan)
      if (!change.ok) return err(change.reason, 409)

      await updatePreapproval(id, priceBody(PLAN_NAMES[input.plan], change.amount))
      // Se o banco não acompanhar, volta o preço: cobrança com valor
      // diferente do plano registrado seria ignorada pelo webhook
      const previous = account.pendingPlan ?? account.plan!
      const revert = () => updatePreapproval(id, priceBody(PLAN_NAMES[previous], PLAN_PRICES[previous]))
        .catch((e: unknown) => console.error('billing-mp-manage: preço não voltou', id, e))
      let saved = false
      try {
        saved = await updateIfSame(admin, row.id, id, toRow(change.patch))
      } catch (e: unknown) {
        await revert()
        throw e
      }
      if (!saved) {
        await revert()
        return err(STALE, 409)
      }
      return json({ success: true })
    }

    if (input.action === 'cancel') {
      const live = account.status === 'active' || account.status === 'past_due' || account.pendingPlan !== null
      if (!live) return err('Essa assinatura já foi cancelada', 409)
      // A data da próxima cobrança é lida antes: é até onde o dono já pagou
      const remote = await getPreapproval(id)
      if (remote.status !== 'cancelled') await updatePreapproval(id, { status: 'cancelled' })
      const patch = cancelPatch(account, remote.next_payment_date, new Date())
      if (!await updateIfSame(admin, row.id, id, toRow(patch))) return err(STALE, 409)
      return json({ success: true })
    }

    return err('Ação inválida')
  } catch (e: unknown) {
    console.error('billing-mp-manage', e instanceof MpError ? { status: e.status, body: e.body } : e)
    return err('Não deu pra falar com o Mercado Pago agora. Tente de novo em instantes.', 502)
  }
})
