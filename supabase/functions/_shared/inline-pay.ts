// Pagamento dentro do site (Pix com QR e cartão): regras sem rede, testadas em
// tests/inlinePay.test.ts.

export const MAX_INSTALLMENTS = 3

export interface CardData {
  token: string              // gerado pelo formulário do MP; o número do cartão nunca passa aqui
  paymentMethodId: string    // visa, master…
  installments: number
  issuerId: string | null
  docType: string | null
  docNumber: string | null
}

const str = (v: unknown, re: RegExp): string | null => (typeof v === 'string' && re.test(v) ? v : null)

export function asEmail(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim() : ''
  return s.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s : null
}

export function parseCard(v: unknown): CardData | null {
  if (!v || typeof v !== 'object') return null
  const c = v as Record<string, unknown>
  const token = str(c.token, /^[\w-]{8,100}$/)
  const paymentMethodId = str(c.paymentMethodId, /^[a-z_]{2,30}$/)
  if (!token || !paymentMethodId || paymentMethodId === 'pix') return null
  const n = Math.trunc(Number(c.installments)) || 1
  return {
    token,
    paymentMethodId,
    installments: Math.min(Math.max(n, 1), MAX_INSTALLMENTS),
    issuerId: str(String(c.issuerId ?? ''), /^\d{1,12}$/),
    docType: str(c.docType, /^[A-Z]{2,10}$/),
    docNumber: str(c.docNumber, /^\d{5,20}$/),
  }
}

/** Antes de abrir outra cobrança: o que fazer com a anterior no MP.
 *  Estado desconhecido bloqueia, pra nunca cobrar duas vezes. */
export function previousCharge(status: string): 'paid' | 'cancel' | 'block' | 'free' {
  if (status === 'approved') return 'paid'
  if (status === 'pending') return 'cancel'
  if (status === 'rejected' || status === 'cancelled') return 'free'
  return 'block'
}

export function buildPayment(i: {
  amount: number; fee: number; paymentId: string; description: string; notificationUrl: string
  email: string; card: CardData | null; expiresAt: string
}) {
  const common = {
    transaction_amount: i.amount,
    application_fee: i.fee,
    external_reference: i.paymentId,
    description: i.description.slice(0, 250),
    notification_url: i.notificationUrl,
  }
  if (!i.card) {
    return { ...common, payment_method_id: 'pix', date_of_expiration: i.expiresAt, payer: { email: i.email } }
  }
  const { card } = i
  return {
    ...common,
    token: card.token,
    payment_method_id: card.paymentMethodId,
    installments: card.installments,
    ...(card.issuerId ? { issuer_id: Number(card.issuerId) } : {}),
    payer: {
      email: i.email,
      ...(card.docType && card.docNumber ? { identification: { type: card.docType, number: card.docNumber } } : {}),
    },
    date_of_expiration: undefined,
  }
}

export interface FeeDetail { type: string; amount: number; fee_payer: string }

/** Quanto o Mercado Pago descontou da barbearia. A comissão da plataforma
 *  (application_fee) fica separada; juros pagos pelo cliente não entram.
 *  null = o MP ainda não informou. */
export function mpFeeOf(details: FeeDetail[] | undefined): number | null {
  if (!details?.length) return null
  const sum = details
    .filter(d => d.type !== 'application_fee' && d.fee_payer !== 'payer')
    .reduce((a, d) => a + Number(d.amount), 0)
  return Math.round(sum * 100) / 100
}

// ── Limite de tentativas ───────────────────────────────────────────────────
// A create-payment não pede login: sem teto, o formulário de cartão serve pra
// testar cartão roubado na conta MP da barbearia.

export type PayStep = 'config' | 'pix' | 'card'
export interface Limit { key: string; max: number; windowSec: number }

const HOUR = 3600
const PER_IP: Record<PayStep, number> = { config: 60, pix: 20, card: 8 }
const PER_TARGET = { pix: 10, card: 5 }   // por horário e por pedido
const PER_SHOP = { pix: 100, card: 30 }   // segura quem troca de IP e cria pedidos

export const ipLimit = (step: PayStep, ip: string): Limit =>
  ({ key: `pay-${step}-ip:${ip}`, max: PER_IP[step], windowSec: HOUR })

/** Conferidos na ordem, parando no primeiro estourado. Só valem depois que o
 *  telefone bateu: id inventado não gasta a cota de ninguém. */
export function chargeLimits(
  step: 'pix' | 'card',
  t: { barbershopId: string; appointmentId: string | null; orderId: string | null },
): Limit[] {
  const targets = [t.appointmentId, t.orderId].filter((v): v is string => !!v)
  return [
    ...targets.map(id => ({ key: `pay-${step}-alvo:${id}`, max: PER_TARGET[step], windowSec: HOUR })),
    { key: `pay-${step}-loja:${t.barbershopId}`, max: PER_SHOP[step], windowSec: HOUR },
  ]
}
