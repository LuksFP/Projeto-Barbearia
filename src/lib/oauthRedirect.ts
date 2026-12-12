// Pra onde vai quem volta do login com Google (/auth/callback).
// Regra: quem ainda não tem conta cria a barbearia; conta pendente vai pagar;
// o resto entra no painel, onde o SaasGuard decide pelo estado da assinatura.

export type OAuthPlan = 'basic' | 'pro' | 'premium'

/** Plano vindo da URL: só os três conhecidos. */
export const asPlan = (v: string | null): OAuthPlan | null =>
  v === 'basic' || v === 'pro' || v === 'premium' ? v : null

export interface OAuthState {
  hasSession: boolean
  account: { status: string; plan: string | null } | null
  /** Faz parte da equipe de uma barbearia (convite aceito) */
  isMember: boolean
  plano: OAuthPlan | null
}

export function afterOAuth(s: OAuthState): string {
  if (!s.hasSession) return '/entrar?erro=oauth'
  if (!s.account) {
    // Equipe convidada não cria outra barbearia
    return s.isMember ? '/dashboard' : `/registrar/completar?plano=${s.plano ?? 'premium'}`
  }
  if (s.account.status === 'pending') return `/pagamento?plano=${s.plano ?? asPlan(s.account.plan) ?? 'pro'}`
  return '/dashboard'
}
