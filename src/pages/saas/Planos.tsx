import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, ArrowLeft } from 'lucide-react'
import { SAAS_PLANS } from '@/types/saas'
import type { SaasPlan } from '@/types/saas'
import { useSaasAccount } from '@/contexts/SaasAccountContext'

// Um bloco separado por plano, todos com a mesma estrutura: pra quem é, preço,
// os três limites que mudam de um plano pro outro (sempre na mesma altura) e,
// embaixo, só o que o plano acrescenta ao anterior. Assim a diferença aparece
// sem ler três listas inteiras.

const PRA_QUEM: Record<SaasPlan, string> = {
  basic: 'Pra quem atende sozinho ou com mais um',
  pro: 'Pra barbearia com equipe',
  premium: 'Pra quem também vende produto pelo link',
}

const LIMITES: { rotulo: string; valores: Record<SaasPlan, string> }[] = [
  { rotulo: 'Equipe', valores: { basic: 'Até 2', pro: 'Sem limite', premium: 'Sem limite' } },
  { rotulo: 'Produtos oferecidos', valores: { basic: '1', pro: 'Até 3', premium: 'Sem limite' } },
  { rotulo: 'Loja no link', valores: { basic: 'Não', pro: 'Não', premium: 'Completa' } },
]

const INCLUI: Record<SaasPlan, { titulo: string; itens: string[] }> = {
  basic: {
    titulo: 'O que vem',
    itens: [
      'Agenda ao vivo em todos os celulares da equipe',
      'Link onde o cliente marca horário, 24h',
      'Confirmação e lembrete prontos no WhatsApp',
      'Ficha do cliente com histórico e observações',
      'Reativação de clientes sumidos',
      'Financeiro por mês, serviço e barbeiro',
      'Cadastro de produtos sem limite',
      'Suporte por e-mail',
    ],
  },
  pro: {
    titulo: 'Tudo do Básico, e mais',
    itens: [
      'Barbeiros sem limite',
      'Aviso de agendamento novo com som no celular',
      'Clube VIP com mensalidade e cobrança por PIX',
      'Comissão por barbeiro e exportação em CSV',
      'Até 3 produtos oferecidos no agendamento',
    ],
  },
  premium: {
    titulo: 'Tudo do Pro, e mais',
    itens: [
      'Loja completa no link, com sacola',
      'Reserva de produto sem marcar horário',
      'Produtos sem limite no agendamento',
      'A gente configura a barbearia junto com você',
    ],
  },
}

const TOM: Record<SaasPlan, { nome: string; check: string; bloco: string; botao: string }> = {
  basic: {
    nome: 'text-white',
    check: 'text-white/60',
    bloco: 'bg-[#131313] border-white/[0.09]',
    botao: 'border border-white/20 text-white/85 hover:border-white/45 hover:bg-white/[0.04]',
  },
  pro: {
    nome: 'text-emerald-400',
    check: 'text-emerald-400',
    bloco: 'bg-[#0d1512] border-emerald-400/40 shadow-[0_0_0_1px_rgba(52,211,153,0.08),0_24px_60px_-30px_rgba(52,211,153,0.35)]',
    botao: 'border border-transparent bg-emerald-500 text-[#04140d] hover:bg-emerald-400',
  },
  premium: {
    nome: 'text-amber-400',
    check: 'text-amber-400',
    bloco: 'bg-[#15120b] border-amber-400/30',
    botao: 'border border-transparent bg-amber-500 text-[#0a0a0a] hover:bg-amber-400',
  },
}

const preco = (valor: number) => valor.toFixed(2).replace('.', ',')

const Planos = () => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const planoAtual = searchParams.get('plano') as SaasPlan | null
  const trialExpired = searchParams.get('trial') === 'expired'
  const { account, hasActivePlan } = useSaasAccount()

  const handleSelect = (plan: SaasPlan) => {
    if (account) {
      // Já paga (ou está cancelando / com cobrança pendente): troca de plano é na Assinatura,
      // sem checkout novo. Teste grátis, pendente ou cancelado → checkout do plano escolhido.
      // Antes, quem estava no teste caía em /registrar e voltava pro painel sem pagar.
      const blockedMp = account.planStatus === 'past_due' && account.hasMpSubscription && !hasActivePlan
      if (!blockedMp && ['active', 'past_due', 'cancelling'].includes(account.planStatus ?? '')) {
        navigate('/dashboard/assinatura')
        return
      }
      navigate(`/pagamento?plano=${plan}`)
      return
    }
    navigate(`/registrar?plano=${plan}`)
  }

  const fimDoTeste = account?.trialEndsAt ? new Date(account.trialEndsAt) : null

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white pt-16">
      {/* Header */}
      <div className="border-b border-[#1a1a1a]">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-white/50 hover:text-white text-sm font-body transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar
          </button>
          <span className="font-heading text-lg text-amber-400 tracking-wider">BARBERPRO</span>
          <button
            onClick={() => navigate('/entrar')}
            className="text-white/50 hover:text-white text-sm font-body transition-colors"
          >
            Já tenho conta
          </button>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-10 md:pt-14 pb-20">

        {trialExpired && (
          <div role="status" className="mb-10 rounded-2xl border border-red-500/25 bg-red-500/[0.07] px-5 py-4">
            <p className="text-red-300 font-semibold font-body">
              Seu teste grátis acabou{fimDoTeste
                ? ` em ${fimDoTeste.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${fimDoTeste.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                : ''}.
            </p>
            <p className="text-white/65 text-sm font-body mt-0.5">
              O painel está bloqueado, mas agenda, clientes e configurações continuam salvos. Escolha um plano e tudo volta como estava.
            </p>
          </div>
        )}

        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-10 md:mb-12">
          <h1 className="font-heading text-5xl md:text-[64px] leading-[0.9] tracking-wide">
            Escolha<br className="hidden md:block" /> seu plano
          </h1>
          <p className="text-white/55 text-sm font-body md:text-right md:max-w-[19rem] md:pb-1">
            Sem taxa de adesão e sem fidelidade. Cancele quando quiser.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-4 lg:gap-5 items-stretch">
          {SAAS_PLANS.map((plan) => {
            const tom = TOM[plan.id]
            const inclui = INCLUI[plan.id]
            const escolhido = planoAtual === plan.id
            return (
              <section
                key={plan.id}
                aria-labelledby={`plano-${plan.id}`}
                className={`relative flex flex-col rounded-[22px] border p-6 lg:p-7 ${tom.bloco} ${escolhido ? 'ring-2 ring-white/30 ring-offset-2 ring-offset-[#0a0a0a]' : ''}`}
              >
                {plan.highlight && (
                  <span className="absolute -top-3 left-6 rounded-full bg-emerald-400 px-3 py-1 text-[11px] font-bold font-body text-[#04140d]">
                    {plan.highlight}
                  </span>
                )}

                <h2 id={`plano-${plan.id}`} className={`font-heading text-[34px] leading-none tracking-wide ${tom.nome}`}>
                  {plan.name}
                </h2>
                <p className="mt-2 text-white/60 text-sm font-body leading-5 md:min-h-[2.5rem]">{PRA_QUEM[plan.id]}</p>

                <p className="mt-5 flex items-baseline gap-1">
                  <span className="text-white/55 text-sm font-body">R$</span>
                  <span className="font-heading text-[52px] leading-none text-white">{preco(plan.price)}</span>
                  <span className="text-white/50 text-sm font-body">/{plan.period}</span>
                </p>

                <button
                  type="button"
                  onClick={() => handleSelect(plan.id)}
                  className={`mt-5 w-full rounded-xl py-3 text-sm font-semibold font-body transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${tom.botao}`}
                >
                  {plan.cta}
                </button>

                <dl className="mt-6 rounded-2xl bg-black/30 border border-white/[0.06] divide-y divide-white/[0.06]">
                  {LIMITES.map((limite) => {
                    const valor = limite.valores[plan.id]
                    return (
                      <div key={limite.rotulo} className="flex items-center justify-between gap-3 px-4 py-2.5">
                        <dt className="whitespace-nowrap text-white/60 text-[13px] font-body">{limite.rotulo}</dt>
                        <dd className={`whitespace-nowrap text-[13px] font-semibold font-body ${valor === 'Não' ? 'text-white/35' : 'text-white'}`}>{valor}</dd>
                      </div>
                    )
                  })}
                </dl>

                <p className="mt-6 mb-3 text-white/85 text-sm font-semibold font-body">{inclui.titulo}</p>
                <ul className="space-y-2.5">
                  {inclui.itens.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-sm font-body text-white/75 leading-snug">
                      <Check className={`mt-0.5 h-4 w-4 shrink-0 ${tom.check}`} strokeWidth={2.5} aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default Planos
