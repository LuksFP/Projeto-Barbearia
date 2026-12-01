// O cliente escolhe Pix ou cartão no site; o checkout do Mercado Pago abre só
// com o escolhido. O saldo em conta do MP não dá pra excluir.
export type PayMethod = 'pix' | 'card'

export const asPayMethod = (v: unknown): PayMethod | null => (v === 'pix' || v === 'card' ? v : null)

// Boleto leva dias pra compensar: não serve pra horário nem reserva
const EXCLUDED: Record<PayMethod, string[]> = {
  pix: ['ticket', 'credit_card', 'debit_card', 'prepaid_card'],
  card: ['ticket', 'bank_transfer', 'debit_card', 'prepaid_card'],
}

export const excludedTypes = (method: PayMethod | null) =>
  (method ? EXCLUDED[method] : ['ticket']).map(id => ({ id }))
