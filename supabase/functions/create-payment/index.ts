// Edge Function: create-payment (sem JWT — quem chama é o cliente no site da
// barbearia, logo depois de agendar e/ou reservar produto).
// Cobra dentro do próprio site, na conta MP da barbearia, com a taxa da
// plataforma como application_fee.
//
// Body: { phone, appointmentId?, orderId?, step, email?, card? }
//   appointmentId → cobra o corte (preço que o banco calculou no agendamento)
//   orderId       → cobra os produtos reservados (preço de product_sales)
//   os dois       → uma cobrança só: corte + "Leve junto no dia"
//   step 'config' → valor e chave pública da barbearia (pro formulário de cartão)
//   step 'pix'    → gera QR e copia e cola (pede e-mail)
//   step 'card'   → cobra o token que o formulário do MP gerou
// O telefone tem que ser o do agendamento/pedido — o id sozinho não basta.
// Nenhum preço vem do navegador. Número de cartão nunca passa aqui.

import { createAdminClient, corsHeaders, json, err } from '../_shared/supabase-admin.ts'
import { MpError, mpFetch, type MpPayment, paymentMethodLabel, platformFee, sellerAccount, UUID_RE } from '../_shared/mp.ts'
import { asEmail, buildPayment, type CardData, chargeLimits, ipLimit, type Limit, mpFeeOf, parseCard, previousCharge } from '../_shared/inline-pay.ts'

const ORDER_MAX_AGE_MS = 2 * 60 * 60_000   // pedido avulso de até 2h atrás
const PIX_TTL_MS = 30 * 60_000             // QR do Pix vale 30 min

interface Line { product_id: string; product_name: string; quantity: number; unit_price: number; total: number; status: string; client_phone: string; client_name: string; created_at: string; barbershop_id: string; appointment_id: string | null }
interface Appt { id: string; barbershop_id: string; client_phone: string; client_name: string; service_name: string; price: number | null; date: string; time: string; status: string }
interface MpItem { title: string; quantity: number; unit_price: number }
type Created = MpPayment & { point_of_interaction?: { transaction_data?: { qr_code?: string; qr_code_base64?: string } } }

const digits = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

/** null = pode seguir. Se o contador falhar, recusa: sem limite não se cobra. */
async function overLimit(admin: ReturnType<typeof createAdminClient>, limits: Limit[]): Promise<Response | null> {
  for (const l of limits) {
    const { data, error } = await admin.rpc('hit_rate_limit', { p_key: l.key, p_limit: l.max, p_window_seconds: l.windowSec })
    if (error) { console.error('rate limit', error); return err('Pagamento online indisponível agora. Pague no local.', 503) }
    if (data !== true) return err('Muitas tentativas de pagamento. Espere um pouco ou pague no local.', 429)
  }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders() })
  if (req.method !== 'POST') return err('Método não permitido', 405)

  let orderId: string | null = null
  let appointmentId: string | null = null
  let phone = ''
  let step = ''
  let email: string | null = null
  let card: CardData | null = null
  try {
    const body: unknown = await req.json()
    if (body && typeof body === 'object') {
      const b = body as Record<string, unknown>
      orderId = typeof b.orderId === 'string' && b.orderId ? b.orderId : null
      appointmentId = typeof b.appointmentId === 'string' && b.appointmentId ? b.appointmentId : null
      phone = typeof b.phone === 'string' ? digits(b.phone) : ''
      step = typeof b.step === 'string' ? b.step : ''
      email = asEmail(b.email)
      card = parseCard(b.card)
    }
  } catch { /* cai nos checks */ }
  if (!orderId && !appointmentId) return err('Nada pra pagar')
  if ((orderId && !UUID_RE.test(orderId)) || (appointmentId && !UUID_RE.test(appointmentId)) || !/^[0-9]{10,13}$/.test(phone)) {
    return err('Pagamento inválido')
  }

  if (step !== 'config' && step !== 'pix' && step !== 'card') return err('Atualize a página e tente de novo')
  if (step !== 'config' && !email) return err('Informe um e-mail válido')
  if (step === 'card' && !card) return err('Confira os dados do cartão')

  const admin = createAdminClient()
  // Por rede, antes de ler qualquer coisa (segura também quem chuta telefone)
  const ip = (req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for') ?? 'unknown')
    .split(',')[0].trim()
  const byIp = await overLimit(admin, [ipLimit(step, ip)])
  if (byIp) return byIp

  const items: MpItem[] = []
  let barbershopId = ''

  // ── Horário ──────────────────────────────────────────────────────────────
  if (appointmentId) {
    const { data: a, error } = await admin
      .from('appointments')
      .select('id, barbershop_id, client_phone, client_name, service_name, price, date, time, status')
      .eq('id', appointmentId)
      .maybeSingle<Appt>()
    if (error) { console.error(error); return err('Falha ao ler o agendamento', 500) }
    if (!a || digits(a.client_phone) !== phone) return err('Agendamento não encontrado', 404)
    if (a.status !== 'pending' && a.status !== 'confirmed') return err('Esse horário não está mais aberto pra pagamento', 409)
    // Horário de Brasília (sem horário de verão desde 2019)
    if (new Date(`${a.date}T${a.time.slice(0, 5)}:00-03:00`).getTime() < Date.now()) {
      return err('Esse horário já passou. Pague na barbearia.', 409)
    }
    const price = Number(a.price ?? 0)
    if (price > 0) {
      items.push({ title: a.service_name || 'Atendimento', quantity: 1, unit_price: price })
    }
    barbershopId = a.barbershop_id
  }

  // ── Produtos ─────────────────────────────────────────────────────────────
  if (orderId) {
    const { data: lines, error } = await admin
      .from('product_sales')
      .select('product_id, product_name, quantity, unit_price, total, status, client_phone, client_name, created_at, barbershop_id, appointment_id')
      .eq('order_id', orderId)
      .returns<Line[]>()
    if (error) { console.error(error); return err('Falha ao ler o pedido', 500) }
    if (!lines?.length || lines[0].client_phone !== phone) return err('Pedido não encontrado', 404)
    if (barbershopId && lines[0].barbershop_id !== barbershopId) return err('Pedido não encontrado', 404)
    if (appointmentId && lines[0].appointment_id && lines[0].appointment_id !== appointmentId) return err('Pedido não encontrado', 404)
    if (lines.some(l => l.status !== 'reservado')) return err('Esse pedido não está mais aberto pra pagamento', 409)
    // Pedido avulso vence em 2h; o do "Leve junto" acompanha o horário
    if (!lines[0].appointment_id && Date.now() - new Date(lines[0].created_at).getTime() > ORDER_MAX_AGE_MS) {
      return err('Esse pedido é antigo demais pra pagar online. Pague na retirada.', 409)
    }
    for (const l of lines) {
      items.push({ title: l.product_name, quantity: l.quantity, unit_price: Number(l.unit_price) })
    }
    barbershopId = lines[0].barbershop_id
  }

  if (!items.length) return err('Nada pra pagar: o valor desse horário fica pra barbearia combinar', 409)

  // ── Pagamento já existente (tentar de novo reaproveita a linha) ──────────
  const filters = [appointmentId && `appointment_id.eq.${appointmentId}`, orderId && `order_id.eq.${orderId}`].filter(Boolean).join(',')
  const { data: existing, error: exErr } = await admin
    .from('online_payments').select('id, status, appointment_id, order_id, mp_payment_id, updated_at').or(filters)
  if (exErr) { console.error(exErr); return err('Falha ao ler pagamentos', 500) }
  if (existing?.some(p => p.status === 'pago')) return err('Já está pago', 409)
  if (existing?.some(p => p.status === 'estornado')) return err('Esse pagamento foi estornado', 409)
  // Se horário e pedido já tinham linhas separadas, junta na do horário e apaga a outra
  const reuse = existing?.find(p => p.appointment_id === appointmentId && appointmentId) ?? existing?.[0] ?? null
  const extra = (existing ?? []).filter(p => p.id !== reuse?.id).map(p => p.id)
  const paymentId = reuse?.id ?? crypto.randomUUID()

  const { data: shop } = await admin
    .from('barbershops').select('name, active').eq('id', barbershopId).maybeSingle()
  if (!shop?.active) return err('Barbearia indisponível', 409)

  let seller
  try {
    seller = await sellerAccount(admin, barbershopId)
  } catch (e: unknown) {
    console.error('sellerAccount', e instanceof MpError ? { status: e.status, body: e.body } : e)
    return err('Pagamento online indisponível agora. Pague na barbearia.', 503)
  }
  if (!seller?.enabled) return err('Essa barbearia não recebe pagamento online', 409)

  const amount = Math.round(items.reduce((a, i) => a + i.unit_price * i.quantity, 0) * 100) / 100

  if (step === 'config') {
    const { data: acc } = await admin.from('mp_accounts').select('public_key').eq('barbershop_id', barbershopId).maybeSingle()
    if (!acc?.public_key) return err('Cartão indisponível nessa barbearia. Use Pix ou pague no local.', 409)
    return json({ publicKey: acc.public_key, amount })
  }

  // Antes de falar com o MP: por horário/pedido e por barbearia
  const byCharge = await overLimit(admin, chargeLimits(step, { barbershopId, appointmentId, orderId }))
  if (byCharge) return byCharge

  const fee = platformFee(amount)

  // ── Trava a linha: dois toques ao mesmo tempo não geram duas cobranças ────
  // Linha nova: o índice único recusa a segunda. Linha existente: só segue
  // quem conseguir trocar o updated_at que leu.
  const busy = () => err('Já tem um pagamento sendo gerado. Espere um instante e tente de novo.', 409)
  const claim = { status: 'pendente', amount, platform_fee: fee, appointment_id: appointmentId, order_id: orderId, updated_at: new Date().toISOString() }
  if (reuse) {
    // Cobrança anterior ainda aberta no MP é cancelada antes de abrir outra
    for (const old of (existing ?? []).filter(p => p.mp_payment_id)) {
      try {
        const prev = await mpFetch<{ status: string }>(`/v1/payments/${old.mp_payment_id}`, seller.token)
        const todo = previousCharge(prev.status)
        if (todo === 'paid') return err('Já está pago', 409)
        if (todo === 'block') return err('Tem um pagamento em análise. Espere a resposta antes de pagar de novo.', 409)
        if (todo === 'cancel') {
          await mpFetch(`/v1/payments/${old.mp_payment_id}`, seller.token, { method: 'PUT', body: JSON.stringify({ status: 'cancelled' }) })
        }
      } catch (e: unknown) {
        // Sem certeza sobre a anterior, não abre outra
        console.error('cobrança anterior', e instanceof MpError ? { status: e.status, body: e.body } : e)
        return err('Não deu pra conferir o pagamento anterior. Tente de novo em instantes.', 502)
      }
    }
    if (extra.length) await admin.from('online_payments').delete().in('id', extra).neq('status', 'pago')
    const { data: won, error } = await admin.from('online_payments')
      .update({ ...claim, mp_payment_id: null })
      .eq('id', paymentId).eq('updated_at', reuse.updated_at).in('status', ['pendente', 'recusado'])
      .select('id')
    if (error) { console.error(error); return err('Falha ao registrar o pagamento', 500) }
    if (!won?.length) return busy()
  } else {
    const { error } = await admin.from('online_payments').insert({ id: paymentId, barbershop_id: barbershopId, ...claim })
    if (error) {
      if (error.code === '23505') return busy()
      console.error(error); return err('Falha ao registrar o pagamento', 500)
    }
  }

  let made: Created
  try {
    made = await mpFetch<Created>('/v1/payments', seller.token, {
      method: 'POST',
      headers: { 'X-Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify(buildPayment({
        amount, fee, paymentId,
        description: `${shop.name}: ${items.map(i => `${i.quantity}x ${i.title}`).join(', ')}`,
        notificationUrl: `${Deno.env.get('SUPABASE_URL')}/functions/v1/mp-webhook?bs=${barbershopId}`,
        email: email!,
        card: step === 'card' ? card : null,
        expiresAt: new Date(Date.now() + PIX_TTL_MS).toISOString(),
      })),
    })
  } catch (e: unknown) {
    console.error('payment', e instanceof MpError ? { status: e.status, body: e.body } : e)
    return err('O Mercado Pago não aceitou a cobrança. Confira os dados ou pague na barbearia.', 502)
  }

  const now = new Date().toISOString()
  const rejected = made.status === 'rejected' || made.status === 'cancelled'
  const { error: saveErr } = await admin.from('online_payments').update({
    mp_payment_id: String(made.id),
    ...(made.status === 'approved' ? { status: 'pago', method: paymentMethodLabel(made), paid_at: now, mp_fee: mpFeeOf(made.fee_details) } : {}),
    ...(rejected ? { status: 'recusado' } : {}),
    updated_at: now,
  }).eq('id', paymentId).in('status', ['pendente', 'recusado'])
  if (saveErr) console.error('salvar cobrança', saveErr) // o webhook confirma pelo external_reference

  const tx = made.point_of_interaction?.transaction_data
  if (step === 'pix' && !tx?.qr_code) return err('O Mercado Pago não devolveu o código Pix. Pague na barbearia.', 502)

  return json({
    paymentId,
    status: made.status === 'approved' ? 'pago' : rejected ? 'recusado' : 'pendente',
    ...(step === 'pix' ? { qrCode: tx!.qr_code, qrImage: tx!.qr_code_base64 ?? '' } : {}),
  })
})
