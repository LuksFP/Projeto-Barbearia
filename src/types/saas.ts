// Tipos da conta SaaS (dono da barbearia que paga para usar a plataforma)
// Separado do auth de clientes da barbearia (AuthContext)

export type SaasPlan = 'basic' | 'pro' | 'premium'

/** Nome do plano como aparece na tela. */
export const PLAN_NAME: Record<SaasPlan, string> = { basic: 'Básico', pro: 'Pro', premium: 'Premium' }
export type SaasPlanStatus = 'pending' | 'active' | 'trial' | 'past_due' | 'cancelling' | 'cancelled'

export interface SaasAccount {
  id: string
  userId: string
  ownerName: string
  email: string
  barbershopName: string
  barbershopSlug: string
  barbershopId: string | null
  plan: SaasPlan | null
  planStatus: SaasPlanStatus | null
  planStartedAt: string | null
  trialEndsAt: string | null
  cancelAt: string | null
  pastDueSince: string | null
  hasStripeSubscription: boolean
  hasMpSubscription: boolean
  /** Plano que espera uma cobrança aprovada no Mercado Pago. */
  mpPendingPlan: SaasPlan | null
  mpPaidAt: string | null
  /** Autorizou a assinatura no Mercado Pago e espera a 1ª cobrança (no teste, ela vem no fim). */
  mpAuthorizedAt: string | null
  mpPayerEmail: string | null
  createdAt: string
}

export interface SaasSignupInput {
  ownerName: string
  email: string
  password: string
  barbershopName: string
  plan: SaasPlan
}

export interface SaasLoginInput {
  email: string
  password: string
}

export interface SaasPaymentCardInput {
  number: string
  name: string
  expiry: string
  cvv: string
}

export interface SaasPlanActivationInput {
  plan: SaasPlan
  paymentCard?: SaasPaymentCardInput
}

export interface SaasSession {
  account: SaasAccount
  accessToken: string | null
}

export interface SaasPlanConfig {
  id: SaasPlan
  name: string
  price: number
  period: 'mês'
  highlight?: string
  description: string
  features: string[]
  cta: string
}

export const SAAS_PLANS: SaasPlanConfig[] = [
  {
    id: 'basic',
    name: 'Básico',
    price: 19.90,
    period: 'mês',
    description: 'O essencial: agenda e agendamento online funcionando hoje, sem complicação.',
    features: [
      'Agenda completa, ao vivo em todos os celulares da equipe',
      'Link de agendamento online 24h pros seus clientes',
      'Cadastro de produtos sem limite, 1 oferecido no fim do agendamento',
      'Até 2 pessoas na equipe, contando você',
      'Ficha de cliente com histórico e observações',
      'Confirmação e lembrete prontos no WhatsApp',
      'Reativação de clientes sumidos',
      'Financeiro com receita por mês, serviço e barbeiro',
      'Suporte por email',
    ],
    cta: 'Começar com Básico',
  },
  {
    id: 'pro',
    name: 'Pro',
    price: 59.90,
    period: 'mês',
    highlight: 'Mais popular',
    description: 'Equipe sem limite e até 3 produtos oferecidos no agendamento.',
    features: [
      'Tudo do Básico',
      'Barbeiros ilimitados',
      'Até 3 produtos oferecidos no fim do agendamento',
      'Aviso de novo agendamento com som e notificação no celular',
      'Clube VIP com controle de mensalidade e cobrança por PIX',
      'Comissão por barbeiro e exportação em CSV',
    ],
    cta: 'Começar com Pro',
  },
  {
    id: 'premium',
    name: 'Premium',
    price: 79.90,
    period: 'mês',
    description: 'Tudo do Pro + loja completa no link.',
    features: [
      'Tudo do Pro',
      'Loja completa no link: sacola, reserva sem horário e produtos sem limite no agendamento',
      'Implantação acompanhada: configuramos a barbearia junto com você',
    ],
    cta: 'Quero o Premium',
  },
]
