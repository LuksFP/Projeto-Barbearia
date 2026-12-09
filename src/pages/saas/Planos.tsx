import { useNavigate, useSearchParams } from 'react-router-dom'
import { Check, ArrowLeft } from 'lucide-react'
import { SAAS_PLANS } from '@/types/saas'
import type { SaasPlan } from '@/types/saas'
import { useSaasAccount } from '@/contexts/SaasAccountContext'

// A tela segue a "tabela de preços" da landing: uma coluna por plano e cada linha é
// uma coisa que o plano entrega, lado a lado. Antes eram três listas soltas que não
// se alinhavam e a mesma informação aparecia três vezes na página.

type Valor = boolean | string
type Linha = { item: string; valores: [Valor, Valor, Valor] }

const GRUPOS: { nome: string; linhas: Linha[] }[] = [
  {
    nome: 'Agenda',
    linhas: [
      { item: 'Agenda ao vivo em todos os celulares da equipe', valores: [true, true, true] },
      { item: 'Link onde o cliente marca horário, 24h', valores: [true, true, true] },
      { item: 'Confirmação e lembrete prontos no WhatsApp', valores: [true, true, true] },
      { item: 'Aviso de agendamento novo com som no celular', valores: [false, true, true] },
    ],
  },
  {
    nome: 'Equipe',
    linhas: [
      { item: 'Pessoas na equipe, contando você', valores: ['Até 2', 'Sem limite', 'Sem limite'] },
      { item: 'Comissão por barbeiro e exportação em CSV', valores: [false, true, true] },
    ],
  },
  {
    nome: 'Clientes',
    linhas: [
      { item: 'Ficha com histórico e observações', valores: [true, true, true] },
      { item: 'Reativação de clientes sumidos', valores: [true, true, true] },
      { item: 'Clube VIP: mensalidade e cobrança por PIX', valores: [false, true, true] },
    ],
  },
  {
    nome: 'Produtos',
    linhas: [
      { item: 'Cadastro de produtos', valores: ['Sem limite', 'Sem limite', 'Sem limite'] },
      { item: 'Oferecidos no fim do agendamento', valores: ['1', 'Até 3', 'Sem limite'] },
      { item: 'Loja completa no link: sacola e reserva sem horário', valores: [false, false, true] },
    ],
  },
  {
    nome: 'Financeiro',
    linhas: [{ item: 'Receita por mês, serviço e barbeiro', valores: [true, true, true] }],
  },
  {
    nome: 'Suporte',
    linhas: [
      { item: 'Suporte por e-mail', valores: [true, true, true] },
      { item: 'Implantação: a gente configura a barbearia com você', valores: [false, false, true] },
    ],
  },
]

const PRA_QUEM: Record<SaasPlan, string> = {
  basic: 'Pra quem atende sozinho ou com mais um',
  pro: 'Pra barbearia com equipe',
  premium: 'Pra quem também vende produto pelo link',
}

const TOM: Record<SaasPlan, { texto: string; check: string; faixa: string; faixaMd: string; topo: string; botao: string }> = {
  basic: {
    texto: 'text-white',
    check: 'text-white/70',
    faixa: 'bg-white/[0.035]',
    faixaMd: 'md:bg-white/[0.035]',
    topo: 'border-t-white/40',
    botao: 'border border-white/20 text-white/80 hover:border-white/50 hover:text-white',
  },
  pro: {
    texto: 'text-emerald-400',
    check: 'text-emerald-400',
    faixa: 'bg-emerald-400/[0.06]',
    faixaMd: 'md:bg-emerald-400/[0.06]',
    topo: 'border-t-emerald-400',
    botao: 'bg-emerald-500 text-[#04140d] hover:bg-emerald-400',
  },
  premium: {
    texto: 'text-amber-400',
    check: 'text-amber-400',
    faixa: 'bg-amber-400/[0.06]',
    faixaMd: 'md:bg-amber-400/[0.06]',
    topo: 'border-t-amber-400',
    botao: 'bg-amber-500 text-[#0a0a0a] hover:bg-amber-400',
  },
}

// Rótulo na 1ª coluna no computador; no celular ele ocupa a linha inteira e os
// três valores ficam embaixo, então a tabela nunca rola pro lado.
const GRADE = 'grid grid-cols-3 md:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]'

const preco = (valor: number) => valor.toFixed(2).replace('.', ',')

const Planos = () => {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const planoAtual = searchParams.get('plano') as SaasPlan | null
  const trialExpired = searchParams.get('trial') === 'expired'
  const { account, hasActivePlan } = useSaasAccount()
  const destaque: SaasPlan = planoAtual && planoAtual in TOM ? planoAtual : 'pro'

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

  // Cabeçalho e botões levam a faixa do plano em destaque sempre. As linhas só no
  // computador: no celular o rótulo ocupa a linha inteira e a faixa sairia picotada.
  const celulaPlano = (id: SaasPlan, extra = '') =>
    `${extra} ${id === destaque ? TOM[id].faixa : ''}`
  const celulaLinha = (id: SaasPlan, extra = '') =>
    `${extra} ${id === destaque ? TOM[id].faixaMd : ''}`

  const botoes = (onde: 'topo' | 'pe') => SAAS_PLANS.map((plan) => (
    <div key={plan.id} className={celulaPlano(plan.id, `px-1.5 md:px-4 ${onde === 'topo' ? 'pt-4 pb-5' : 'py-5'}`)}>
      <button
        type="button"
        onClick={() => handleSelect(plan.id)}
        className={`w-full rounded-[5px] py-2.5 text-[13px] md:text-sm font-semibold font-body transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${TOM[plan.id].botao}`}
      >
        <span className="md:hidden">Escolher</span>
        <span className="hidden md:inline">{plan.cta}</span>
      </button>
    </div>
  ))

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
          <div role="status" className="mb-10 border-l-2 border-red-500 bg-red-500/[0.07] pl-4 pr-5 py-3.5">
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

        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-12 md:mb-14">
          <h1 className="font-heading text-5xl md:text-[64px] leading-[0.9] tracking-wide">
            Escolha<br className="hidden md:block" /> seu plano
          </h1>
          <p className="text-white/55 text-sm font-body md:text-right md:max-w-[19rem] md:pb-1">
            Sem taxa de adesão e sem fidelidade. Cancele quando quiser.
          </p>
        </div>

        <div role="table" aria-label="Comparação dos planos" className="border-b border-white/10">
          {/* Cabeçalho: nome, pra quem é, preço e botão de cada plano */}
          <div role="row" className={GRADE}>
            <div role="columnheader" className="hidden md:flex items-end pb-5 pr-6">
              <p className="text-white/45 text-xs font-body leading-relaxed">
                Preço por barbearia, cobrado todo mês. Cadastrar produto é livre em todos.
              </p>
            </div>
            {SAAS_PLANS.map((plan) => {
              const tom = TOM[plan.id]
              const ehDestaque = plan.id === destaque
              return (
                <div
                  key={plan.id}
                  role="columnheader"
                  className={celulaPlano(plan.id, `relative flex flex-col px-2 md:px-5 pt-5 border-t-2 ${ehDestaque ? tom.topo : 'border-t-white/10'}`)}
                >
                  {plan.highlight && (
                    <span className="absolute -top-[11px] left-2 md:left-5 bg-emerald-400 text-[#04140d] text-[10px] md:text-[11px] font-bold font-body px-1.5 md:px-2 py-0.5 rounded-[3px] whitespace-nowrap">
                      {plan.highlight}
                    </span>
                  )}
                  <p className={`font-heading text-2xl md:text-3xl tracking-wide ${tom.texto}`}>{plan.name}</p>
                  <p className="text-white/55 text-[11px] md:text-[13px] font-body leading-snug mt-1">
                    {PRA_QUEM[plan.id]}
                  </p>
                  <p className="mt-auto pt-3 md:pt-4 flex items-baseline gap-0.5 whitespace-nowrap">
                    <span className="text-white/50 text-xs md:text-sm font-body mr-0.5">R$</span>
                    <span className="font-heading text-[32px] md:text-5xl leading-none text-white">{preco(plan.price)}</span>
                    <span className="text-white/45 text-[11px] md:text-sm font-body">/{plan.period}</span>
                  </p>
                </div>
              )
            })}
          </div>
          <div role="row" className={GRADE}>
            <div className="hidden md:block" />
            {botoes('topo')}
          </div>

          {GRUPOS.map((grupo) => (
            <div key={grupo.nome} role="rowgroup">
              <div role="row" className={GRADE}>
                <div role="rowheader" className="col-span-3 md:col-span-1 pt-7 pb-2">
                  <p className="font-heading text-xl tracking-wider text-amber-400/90">{grupo.nome}</p>
                </div>
                {SAAS_PLANS.map((plan) => (
                  <div key={plan.id} aria-hidden className={celulaLinha(plan.id, 'hidden md:block')} />
                ))}
              </div>

              {grupo.linhas.map((linha) => (
                <div key={linha.item} role="row" className={`${GRADE} border-t border-white/[0.07]`}>
                  <div role="rowheader" className="col-span-3 md:col-span-1 pt-3 md:py-3.5 md:pr-6 text-white/80 text-sm font-body leading-snug">
                    {linha.item}
                  </div>
                  {linha.valores.map((valor, i) => {
                    const plan = SAAS_PLANS[i]
                    return (
                      <div
                        key={plan.id}
                        role="cell"
                        className={celulaLinha(plan.id, 'flex items-center justify-center md:justify-start px-2 md:px-5 py-2.5 md:py-3.5 text-center md:text-left')}
                      >
                        {valor === true ? (
                          <>
                            <Check className={`w-[18px] h-[18px] ${TOM[plan.id].check}`} strokeWidth={2.5} aria-hidden />
                            <span className="sr-only">Incluso no {plan.name}</span>
                          </>
                        ) : valor === false ? (
                          <>
                            <span className="block w-3 h-px bg-white/25" aria-hidden />
                            <span className="sr-only">Não incluso no {plan.name}</span>
                          </>
                        ) : (
                          <span className="text-white text-[13px] md:text-sm font-semibold font-body leading-tight">{valor}</span>
                        )}
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          ))}

          <div role="row" className={`${GRADE} border-t border-white/[0.07] mt-2`}>
            <div className="hidden md:block" />
            {botoes('pe')}
          </div>
        </div>
      </div>
    </div>
  )
}

export default Planos
