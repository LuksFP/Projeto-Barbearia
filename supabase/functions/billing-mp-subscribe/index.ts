// Edge Function: billing-mp-subscribe
// Cria a assinatura mensal no Mercado Pago (sem preapproval_plan) e devolve a
// página onde o dono escolhe como pagar. O plano só libera pelo webhook.
//
// Body: { plan, payerEmail } → { url }

import { corsHeaders, json, err } from '../_shared/supabase-admin.ts'
import { appUrl, MpError } from '../_shared/mp.ts'
import { createPreapproval, getPreapproval, ownAccount, updateIfSame, updatePreapproval } from '../_shared/mp-subs.ts'
import { canSubscribe, isPlan, PLAN_NAMES, PLAN_PRICES, toAccount, toRow } from '../_shared/subscription.ts'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MP_DOWN = 'Não deu pra abrir o pagamento no Mercado Pago agora. Tente de novo em instantes.'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders() })
  if (req.method !== 'POST') return err('Método não permitido', 405)

  const who = await ownAccount(req)
  if ('error' in who) return err(who.error, who.status)

  const body: unknown = await req.json().catch(() => null)
  const input = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  const plan = input.plan
  const payerEmail = typeof input.payerEmail === 'string' ? input.payerEmail.trim().toLowerCase() : ''
  if (!isPlan(plan)) return err('Plano inválido')
  if (payerEmail.length > 254 || !EMAIL_RE.test(payerEmail)) return err('Informe o e-mail da sua conta Mercado Pago')

  const { admin, row } = who
  const account = toAccount(row)

  try {
    let remoteStatus: string | null = null
    if (account.preapprovalId) {
      remoteStatus = await getPreapproval(account.preapprovalId)
        .then(p => p.status as string)
        .catch((e: unknown) => {
          if (e instanceof MpError && e.status === 404) return null
          throw e
        })
    }

    const check = canSubscribe(account, remoteStatus)
    if (!check.ok) return err(check.reason, 409)
    if (check.cancelPrevious && account.preapprovalId) {
      await updatePreapproval(account.preapprovalId, { status: 'cancelled' })
    }

    const created = await createPreapproval({
      reason: `BarberPro ${PLAN_NAMES[plan]}`,
      external_reference: row.id,
      payer_email: payerEmail,
      back_url: `${appUrl()}/dashboard/assinatura?assinatura=retorno`,
      status: 'pending',
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: PLAN_PRICES[plan],
        currency_id: 'BRL',
        ...(check.startDate ? { start_date: check.startDate } : {}),
      },
    })

    // Sem o vínculo gravado a cobrança não liberaria nada: desfaz no MP
    const undo = () => updatePreapproval(created.id, { status: 'cancelled' })
      .catch((e: unknown) => console.error('billing-mp-subscribe: não cancelou', created.id, e))
    let saved = false
    try {
      saved = await updateIfSame(admin, row.id, account.preapprovalId, {
        ...toRow({ preapprovalId: created.id, pendingPlan: plan, paidAt: null, authorizedAt: null }),
        mp_payer_email: payerEmail,
      })
    } catch (e: unknown) {
      await undo()
      throw e
    }
    if (!saved) {
      await undo()
      return err('Sua assinatura mudou em outra aba. Atualize a página.', 409)
    }

    return json({ url: created.init_point })
  } catch (e: unknown) {
    console.error('billing-mp-subscribe', e instanceof MpError ? { status: e.status, body: e.body } : e)
    return err(MP_DOWN, 502)
  }
})
