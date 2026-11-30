// Edge Function: billing-mp-webhook (sem JWT — quem chama é o Mercado Pago).
// Avisos de "Planos e assinaturas" da aplicação BarberProNexioAssinaturas.
//
// Não confia no corpo: pega o id, busca o objeto na API do MP com o token da
// plataforma e pergunta às regras (subscription.ts) o que fazer.
// 200 = nada a reenviar. 500 = erro nosso, o MP reenvia.
//
// Os formatos dos avisos ainda não foram confirmados com um pagamento real:
// por isso o log mostra o tipo e os nomes dos campos (nunca os valores).

import { createAdminClient, json } from '../_shared/supabase-admin.ts'
import { MpError, mpFetch, UUID_RE, webhookSignatureOk } from '../_shared/mp.ts'
import { getPreapproval, subsToken, updatePreapproval, type Preapproval } from '../_shared/mp-subs.ts'
import { decide, toAccount, toRow, type Email, type MpEvent } from '../_shared/subscription.ts'

type Admin = ReturnType<typeof createAdminClient>
type Row = Record<string, unknown> & { id: string; user_id: string; owner_name: string; plan: string | null }

interface Loaded { event: MpEvent; remoteStatus: string; externalReference: string | null }

const record = (v: unknown): Record<string, unknown> => v && typeof v === 'object' ? v as Record<string, unknown> : {}

async function loadPreapproval(id: string): Promise<Loaded> {
  const p: Preapproval = await getPreapproval(id)
  console.log('billing-mp-webhook preapproval: campos', Object.keys(p).join(','))
  if (!p.id || !p.status) throw new Error('preapproval sem id/status')
  return {
    event: { kind: 'preapproval', preapprovalId: p.id, status: p.status, nextPaymentDate: p.next_payment_date ?? null },
    remoteStatus: p.status,
    externalReference: p.external_reference,
  }
}

async function loadCharge(id: string): Promise<Loaded> {
  const raw = record(await mpFetch<unknown>(`/authorized_payments/${id}`, subsToken()))
  const payment = record(raw.payment)
  console.log('billing-mp-webhook cobrança: campos', Object.keys(raw).join(','), '| payment:', Object.keys(payment).join(','))
  const amount = Number(raw.transaction_amount)
  if (typeof raw.preapproval_id !== 'string' || typeof raw.debit_date !== 'string' || !Number.isFinite(amount)) {
    throw new Error('cobrança sem preapproval_id/debit_date/transaction_amount')
  }
  const status = typeof payment.status === 'string' ? payment.status : String(raw.status ?? 'sem status')
  const result = status === 'approved' ? 'approved' : status === 'rejected' ? 'rejected' : 'other'
  return {
    event: { kind: 'charge', preapprovalId: raw.preapproval_id, result, amount, date: raw.debit_date },
    remoteStatus: status,
    externalReference: typeof raw.external_reference === 'string' ? raw.external_reference : null,
  }
}

/** Conta pelo vínculo atual; assinatura antiga é achada pelo external_reference. */
async function findAccount(admin: Admin, loaded: Loaded): Promise<Row | null> {
  const byId = await admin.from('saas_accounts').select('*')
    .eq('mp_preapproval_id', loaded.event.preapprovalId).maybeSingle()
  if (byId.error) throw byId.error
  if (byId.data) return byId.data as Row

  const reference = loaded.externalReference
    ?? (await getPreapproval(loaded.event.preapprovalId)).external_reference
  if (!reference || !UUID_RE.test(reference)) return null
  const byRef = await admin.from('saas_accounts').select('*').eq('id', reference).maybeSingle()
  if (byRef.error) throw byRef.error
  return byRef.data as Row | null
}

async function sendEmail(admin: Admin, row: Row, type: Email, plan: string | null) {
  try {
    const { data } = await admin.auth.admin.getUserById(row.user_id)
    const to = data.user?.email
    if (!to) return
    const { error } = await admin.functions.invoke('send-email', {
      body: { type, to, ownerName: row.owner_name, plan },
    })
    if (error) console.error('billing-mp-webhook e-mail', type, error)
  } catch (e: unknown) {
    console.error('billing-mp-webhook e-mail', type, e)
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: true })

  const url = new URL(req.url)
  const body = record(await req.json().catch(() => null))
  const type = String(body.type ?? url.searchParams.get('type') ?? url.searchParams.get('topic') ?? '')
  const id = String(record(body.data).id ?? url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? '')

  if (type !== 'subscription_preapproval' && type !== 'subscription_authorized_payment') {
    console.log('billing-mp-webhook: tipo ignorado', type || 'sem tipo', '| campos', Object.keys(body).join(','))
    return json({ ignored: 'tipo' })
  }
  if (!/^[a-zA-Z0-9]{1,64}$/.test(id)) return json({ ignored: 'id' })

  if (await webhookSignatureOk(req, id, 'MP_SUBS_WEBHOOK_SECRET') === false) {
    console.warn('billing-mp-webhook: assinatura inválida', type, id)
    return json({ error: 'assinatura' }, 401)
  }

  const admin = createAdminClient()
  let claimed: string | null = null
  const release = async () => {
    if (claimed) await admin.from('processed_mp_events').delete().eq('event_key', claimed)
  }

  try {
    const loaded = type === 'subscription_preapproval' ? await loadPreapproval(id) : await loadCharge(id)
    const row = await findAccount(admin, loaded)
    if (!row) return json({ ignored: 'sem conta' })

    const account = toAccount(row)
    const decision = decide(account, loaded.event, new Date())

    if (decision.action === 'ignore') {
      // Dinheiro recebido por assinatura que não vale mais: precisa de estorno à mão
      const log = decision.reason === 'cobrança de assinatura antiga' ? console.error : console.log
      log('billing-mp-webhook ignorado:', decision.reason, '| conta', row.id, '| id', id)
      return json({ ignored: decision.reason })
    }
    if (decision.action === 'cancel_remote') {
      await updatePreapproval(decision.preapprovalId, { status: 'cancelled' })
      return json({ ok: 'assinatura antiga cancelada' })
    }

    const key = `${loaded.event.kind}:${id}:${loaded.remoteStatus}`
    const claim = await admin.from('processed_mp_events').insert({ event_key: key })
    if (claim.error) {
      if (claim.error.code === '23505') return json({ ok: 'repetido' })
      throw claim.error
    }
    claimed = key

    // Só grava se a conta continua como foi lida (um cancelamento no meio, por
    // exemplo, não pode ser desfeito por esta cobrança)
    let query = admin.from('saas_accounts').update({
      ...toRow(decision.patch),
      ...(decision.email === 'welcome' ? { plan_started_at: new Date().toISOString() } : {}),
    }).eq('id', row.id)
    for (const [column, value] of [
      ['mp_preapproval_id', account.preapprovalId], ['mp_paid_at', account.paidAt], ['plan_status', account.status],
    ] as const) {
      query = value === null ? query.is(column, null) : query.eq(column, value)
    }
    const { data: written, error } = await query.select('id')
    if (error) throw error
    if (!written?.length) throw new Error('a conta mudou durante o processamento')

    if (decision.email) await sendEmail(admin, row, decision.email, decision.patch.plan ?? row.plan)
    return json({ ok: true })
  } catch (e: unknown) {
    if (e instanceof MpError && e.status === 404) return json({ ignored: 'não encontrado' })
    console.error('billing-mp-webhook', e instanceof MpError ? { status: e.status, body: e.body } : e)
    await release()
    return json({ error: 'tente de novo' }, 500)
  }
})
