// Chamadas da assinatura do BarberPro (aplicação MP BarberProNexioAssinaturas,
// conta da plataforma). As regras ficam em subscription.ts.
//
// Secrets: MP_SUBS_ACCESS_TOKEN; MP_SUBS_WEBHOOK_SECRET (opcional); APP_URL.

import { mpFetch } from './mp.ts'
import { createAdminClient } from './supabase-admin.ts'

export interface Preapproval {
  id: string
  status: 'pending' | 'authorized' | 'paused' | 'cancelled'
  init_point: string
  external_reference: string | null
  next_payment_date: string | null
  auto_recurring: { transaction_amount: number }
}

export function subsToken(): string {
  const token = Deno.env.get('MP_SUBS_ACCESS_TOKEN')
  if (!token) throw new Error('MP_SUBS_ACCESS_TOKEN ausente')
  return token
}

export const getPreapproval = (id: string) =>
  mpFetch<Preapproval>(`/preapproval/${encodeURIComponent(id)}`, subsToken())

export const createPreapproval = (input: Record<string, unknown>) =>
  mpFetch<Preapproval>('/preapproval', subsToken(), { method: 'POST', body: JSON.stringify(input) })

export const updatePreapproval = (id: string, body: Record<string, unknown>) =>
  mpFetch<Preapproval>(`/preapproval/${encodeURIComponent(id)}`, subsToken(), { method: 'PUT', body: JSON.stringify(body) })

type AccountRow = Record<string, unknown> & { id: string }
type OwnAccount =
  | { error: string; status: number }
  | { admin: ReturnType<typeof createAdminClient>; userId: string; row: AccountRow }

/** Linha de saas_accounts do usuário logado (JWT do header). */
export async function ownAccount(req: Request): Promise<OwnAccount> {
  const auth = req.headers.get('Authorization')
  if (!auth) return { error: 'Não autorizado', status: 401 }
  const admin = createAdminClient()
  const { data: { user } } = await admin.auth.getUser(auth.replace('Bearer ', ''))
  if (!user) return { error: 'Não autorizado', status: 401 }
  const { data, error } = await admin.from('saas_accounts').select('*').eq('user_id', user.id).maybeSingle()
  if (error) {
    console.error('ownAccount', error)
    return { error: 'Falha ao ler a conta', status: 500 }
  }
  if (!data) return { error: 'Conta não encontrada', status: 404 }
  return { admin, userId: user.id, row: data as AccountRow }
}

/**
 * Grava só se o vínculo com o MP ainda é o que foi lido (duas abas não se
 * atropelam). false = outra ação mudou a conta no meio.
 */
export async function updateIfSame(
  admin: ReturnType<typeof createAdminClient>,
  accountId: string,
  readPreapprovalId: string | null,
  values: Record<string, unknown>,
): Promise<boolean> {
  const query = admin.from('saas_accounts').update(values).eq('id', accountId)
  const filtered = readPreapprovalId === null
    ? query.is('mp_preapproval_id', null)
    : query.eq('mp_preapproval_id', readPreapprovalId)
  const { data, error } = await filtered.select('id')
  if (error) throw new Error(`updateIfSame: ${error.message}`)
  return (data?.length ?? 0) > 0
}
