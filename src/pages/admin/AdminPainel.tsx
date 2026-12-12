import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Loader2, LogOut, RefreshCw } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import NotFound from '@/pages/NotFound'
import AdminSugestoes from './AdminSugestoes'

/**
 * Painel do dono da plataforma: quantas barbearias assinam, quanto entra por mês,
 * quem está no teste e quem saiu. Lê a RPC platform_admin_overview, que só
 * responde pra quem está na tabela platform_admins.
 * /admin é 404 pra quem não é admin (deslogado ou logado com outra conta): a rota
 * não se revela. O login fica em /admin/entrar (AdminEntrar, mais abaixo).
 * Visual segue o painel da barbearia (fundo #0a0a0a, dourado, font-heading).
 */

interface Conta {
  id: string
  dono: string | null
  email: string | null
  barbearia: string | null
  slug: string | null
  plano: 'basic' | 'pro' | 'premium' | null
  status: string | null
  pago: boolean
  meio: 'stripe' | 'mercado_pago' | null
  valor_mensal: number
  criado_em: string
  teste_ate: string | null
  cancela_em: string | null
  atrasado_desde: string | null
  ultimo_acesso: string | null
  agendamentos_30d: number
  clientes: number
}

type Situacao = 'pagando' | 'teste' | 'teste_vencido' | 'cortesia' | 'atrasado' | 'cancelado' | 'incompleto'
type Filtro = 'todas' | 'pagando' | 'teste' | 'cortesia' | 'saiu'

const PLANO: Record<string, string> = { basic: 'Básico', pro: 'Pro', premium: 'Premium' }

const SITUACAO: Record<Situacao, { label: string; cls: string }> = {
  pagando: { label: 'Pagando', cls: 'text-emerald-300 bg-emerald-400/10 border-emerald-400/25' },
  teste: { label: 'Em teste', cls: 'text-amber-300 bg-amber-400/10 border-amber-400/25' },
  teste_vencido: { label: 'Teste acabou', cls: 'text-orange-300 bg-orange-400/10 border-orange-400/25' },
  cortesia: { label: 'Cortesia', cls: 'text-sky-300 bg-sky-400/10 border-sky-400/25' },
  atrasado: { label: 'Pagamento atrasado', cls: 'text-red-300 bg-red-400/10 border-red-400/25' },
  cancelado: { label: 'Cancelou', cls: 'text-white/60 bg-white/[0.04] border-white/10' },
  incompleto: { label: 'Não terminou o cadastro', cls: 'text-white/60 bg-white/[0.04] border-white/10' },
}

const DIA = 86_400_000
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dataCurta = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '') : '—'

function haQuanto(iso: string | null): string {
  if (!iso) return 'nunca'
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / DIA)
  if (dias <= 0) return 'hoje'
  if (dias === 1) return 'ontem'
  if (dias < 30) return `há ${dias} dias`
  const meses = Math.floor(dias / 30)
  return meses === 1 ? 'há 1 mês' : `há ${meses} meses`
}

function situacao(c: Conta): Situacao {
  if (c.pago) return 'pagando'
  switch (c.status) {
    case 'active': return 'cortesia'
    case 'trial': return c.teste_ate && new Date(c.teste_ate).getTime() < Date.now() ? 'teste_vencido' : 'teste'
    case 'past_due': return 'atrasado'
    case 'cancelled': case 'canceled': return 'cancelado'
    default: return 'incompleto'
  }
}

function diasDeTeste(c: Conta): number | null {
  if (!c.teste_ate) return null
  return Math.ceil((new Date(c.teste_ate).getTime() - Date.now()) / DIA)
}

function noFiltro(s: Situacao, f: Filtro): boolean {
  if (f === 'todas') return true
  if (f === 'pagando') return s === 'pagando' || s === 'atrasado'
  if (f === 'teste') return s === 'teste' || s === 'teste_vencido'
  if (f === 'cortesia') return s === 'cortesia'
  return s === 'cancelado' || s === 'incompleto'
}

export default function AdminPainel() {
  const [session, setSession] = useState<Session | null>(null)
  const [checandoSessao, setChecandoSessao] = useState(true)
  const [contas, setContas] = useState<Conta[] | null>(null)
  const [geradoEm, setGeradoEm] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [semAcesso, setSemAcesso] = useState(false)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todas')

  const navigate = useNavigate()

  useEffect(() => {
    // Fora dos buscadores mesmo que alguém publique o link.
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex, nofollow'
    document.head.appendChild(robots)
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setChecandoSessao(false)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => {
      subscription.unsubscribe()
      robots.remove()
    }
  }, [])

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro('')
    const { data, error } = await supabase.rpc('platform_admin_overview')
    setCarregando(false)
    if (error) {
      if (error.code === '42501') setSemAcesso(true)
      else setErro('Não deu pra carregar os números. Tente de novo.')
      return
    }
    const d = data as unknown as { gerado_em: string; contas: Conta[] }
    setSemAcesso(false)
    setContas(d.contas)
    setGeradoEm(d.gerado_em)
  }, [])

  useEffect(() => {
    if (session) void carregar()
    else { setContas(null); setSemAcesso(false) }
  }, [session, carregar])

  const linhas = useMemo(() => (contas ?? []).map(c => ({ c, s: situacao(c) })), [contas])

  const resumo = useMemo(() => {
    const conta = (s: Situacao[]) => linhas.filter(l => s.includes(l.s)).length
    const pagantes = linhas.filter(l => l.s === 'pagando')
    const mrr = pagantes.reduce((t, l) => t + Number(l.c.valor_mensal), 0)
    const porPlano = (['basic', 'pro', 'premium'] as const).map(p => ({
      plano: p, n: pagantes.filter(l => l.c.plano === p).length,
    }))
    const novos30 = linhas.filter(l => Date.now() - new Date(l.c.criado_em).getTime() <= 30 * DIA).length
    const acabando = linhas
      .filter(l => l.s === 'teste' && (diasDeTeste(l.c) ?? 99) <= 3)
      .sort((a, b) => (diasDeTeste(a.c) ?? 0) - (diasDeTeste(b.c) ?? 0))
    const jaTestaram = linhas.filter(l => l.c.teste_ate || l.s === 'pagando' || l.s === 'cancelado').length
    return {
      pagando: pagantes.length,
      mrr,
      porPlano,
      teste: conta(['teste']),
      cortesia: conta(['cortesia']),
      saiu: conta(['cancelado', 'teste_vencido']),
      atrasado: conta(['atrasado']),
      novos30,
      acabando,
      conversao: jaTestaram ? Math.round((pagantes.length / jaTestaram) * 100) : null,
    }
  }, [linhas])

  const visiveis = linhas.filter(l => noFiltro(l.s, filtro))
  const liberado = contas !== null

  useEffect(() => {
    if (liberado) document.title = 'Admin · BarberPro'
  }, [liberado])

  // Sem sessão ou conta que não é admin: a página finge que não existe.
  if (!checandoSessao && (!session || semAcesso)) return <NotFound />
  // Enquanto confere o acesso não mostra nada do painel (nem o cabeçalho).
  if (!liberado) {
    if (erro) return <NotFound />
    return <div className="min-h-screen bg-[#0d0b09]" />
  }

  return (
    <Tela>
      <header className="border-b border-white/5">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-14 flex items-center gap-4">
          <span className="font-heading text-lg text-amber-400 tracking-wider">BARBERPRO</span>
          <span className="text-white/45 text-xs font-body uppercase tracking-[0.2em]">plataforma</span>
          <div className="ml-auto flex items-center gap-1">
            <button
              onClick={() => void carregar()}
              disabled={carregando}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/[0.05] text-xs font-body disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${carregando ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{geradoEm ? `Atualizado ${new Date(geradoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Atualizar'}</span>
            </button>
            <button
              onClick={() => { void supabase.auth.signOut().then(() => navigate('/admin/entrar', { replace: true })) }}
              aria-label="Sair"
              className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/[0.05]"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-5 sm:px-8 pb-24">
        {erro && <p className="mt-6 text-red-300 text-sm font-body">{erro}</p>}

        {!contas ? (
          <Loader2 className="w-5 h-5 animate-spin text-white/50 mx-auto mt-32" />
        ) : (
          <>
            {/* Número principal grande à esquerda; o resto em faixa com divisórias, sem cartão. */}
            <section className="pt-10 sm:pt-14 grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-10 lg:gap-16 items-end">
              <div>
                <p className="text-white/60 text-xs font-body uppercase tracking-[0.2em] mb-3">Barbearias pagando</p>
                <div className="flex items-end gap-5 flex-wrap">
                  <span className="font-heading text-[7.5rem] sm:text-[9rem] leading-[0.8] text-white tabular-nums">{resumo.pagando}</span>
                  <div className="pb-2">
                    <p className="font-heading text-3xl sm:text-4xl text-amber-400 tracking-wide tabular-nums">{brl(resumo.mrr)}</p>
                    <p className="text-white/60 text-sm font-body">entrando por mês</p>
                  </div>
                </div>
                <p className="mt-5 text-white/65 text-sm font-body">
                  {resumo.porPlano.map((p, i) => (
                    <span key={p.plano}>
                      {i > 0 && <span className="text-white/25 mx-2">·</span>}
                      <span className="text-white tabular-nums">{p.n}</span> {PLANO[p.plano]}
                    </span>
                  ))}
                  {resumo.atrasado > 0 && (
                    <span className="text-red-300"><span className="text-white/25 mx-2">·</span>{resumo.atrasado} com pagamento atrasado</span>
                  )}
                </p>
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 border-t border-white/10">
                <Numero rotulo="Em teste" valor={resumo.teste} />
                <Numero rotulo="Cortesia" valor={resumo.cortesia} dica="liberadas sem pagar" />
                <Numero rotulo="Saíram" valor={resumo.saiu} dica="cancelou ou o teste acabou" />
                <Numero rotulo="Novas em 30 dias" valor={resumo.novos30} dica={resumo.conversao !== null ? `${resumo.conversao}% de quem testou paga` : undefined} />
              </dl>
            </section>

            {resumo.acabando.length > 0 && (
              <section className="mt-12 border-l-2 border-amber-400 pl-5">
                <h2 className="font-heading text-xl tracking-wide text-white">TESTE ACABANDO</h2>
                <p className="text-white/60 text-sm font-body mb-3">Bom momento pra chamar no WhatsApp.</p>
                <ul className="space-y-1.5">
                  {resumo.acabando.map(({ c }) => {
                    const d = diasDeTeste(c) ?? 0
                    return (
                      <li key={c.id} className="text-sm font-body text-white/80">
                        <span className="text-white">{c.barbearia ?? 'Sem nome'}</span>
                        <span className="text-white/50"> · {c.dono ?? c.email}</span>
                        <span className="text-amber-300"> · {d <= 0 ? 'acaba hoje' : d === 1 ? 'acaba amanhã' : `faltam ${d} dias`}</span>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            <AdminSugestoes />

            <section className="mt-14">
              <div className="flex flex-wrap items-baseline gap-x-6 gap-y-3 mb-4">
                <h2 className="font-heading text-2xl tracking-wide text-white">CONTAS <span className="text-white/45 tabular-nums">{linhas.length}</span></h2>
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar contas">
                  {([
                    ['todas', 'Todas'], ['pagando', 'Pagando'], ['teste', 'Em teste'], ['cortesia', 'Cortesia'], ['saiu', 'Saíram'],
                  ] as const).map(([f, label]) => (
                    <button
                      key={f}
                      role="tab"
                      aria-selected={filtro === f}
                      onClick={() => setFiltro(f)}
                      className={`px-3 py-1 rounded-full text-xs font-body border transition-colors ${
                        filtro === f ? 'bg-amber-400 text-black border-amber-400' : 'border-white/10 text-white/70 hover:text-white hover:border-white/25'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {visiveis.length === 0 ? (
                <p className="py-12 text-white/55 text-sm font-body border-t border-white/10">Nenhuma conta nesse filtro.</p>
              ) : (
                <div className="border-t border-white/10">
                  <div className="hidden md:grid grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,0.7fr)] gap-4 py-2.5 text-[11px] font-body uppercase tracking-[0.14em] text-white/50">
                    <span>Barbearia</span><span>Situação</span><span>Plano</span><span>Entrou</span><span>Último acesso</span><span className="text-right">Uso 30d</span>
                  </div>
                  <ul>
                    {visiveis.map(({ c, s }) => <Linha key={c.id} c={c} s={s} />)}
                  </ul>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </Tela>
  )
}

function Tela({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-[#0a0a0a] text-white">{children}</div>
}

function Numero({ rotulo, valor, dica }: { rotulo: string; valor: number; dica?: string }) {
  return (
    <div className="py-4 pr-4 border-b border-white/10">
      <dt className="text-white/60 text-xs font-body">{rotulo}</dt>
      <dd className="font-heading text-4xl text-white tabular-nums mt-1">{valor}</dd>
      {dica && <dd className="text-white/50 text-[11px] font-body leading-snug mt-0.5">{dica}</dd>}
    </div>
  )
}

function Linha({ c, s }: { c: Conta; s: Situacao }) {
  const sit = SITUACAO[s]
  const d = diasDeTeste(c)
  const detalhe =
    s === 'pagando' ? `${brl(Number(c.valor_mensal))}/mês${c.meio ? ` · ${c.meio === 'mercado_pago' ? 'Mercado Pago' : 'Stripe'}` : ''}${c.cancela_em ? ` · cancela ${dataCurta(c.cancela_em)}` : ''}`
    : s === 'teste' && d !== null ? (d <= 0 ? 'acaba hoje' : `faltam ${d} ${d === 1 ? 'dia' : 'dias'}`)
    : s === 'teste_vencido' ? `acabou ${dataCurta(c.teste_ate)}`
    : s === 'atrasado' ? `desde ${dataCurta(c.atrasado_desde)}`
    : ''

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1fr)_minmax(0,0.7fr)] gap-x-4 gap-y-1.5 py-4 border-b border-white/[0.06] items-center">
      <div className="min-w-0">
        {c.slug ? (
          <Link to={`/b/${c.slug}`} target="_blank" className="text-white text-sm font-body hover:text-amber-300 truncate block">
            {c.barbearia ?? 'Sem nome'}
          </Link>
        ) : (
          <span className="text-white text-sm font-body truncate block">{c.barbearia ?? 'Sem nome'}</span>
        )}
        <span className="text-white/55 text-xs font-body truncate block">{[c.dono, c.email].filter(Boolean).join(' · ')}</span>
      </div>
      <div className="justify-self-end md:justify-self-start text-right md:text-left">
        <span className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-body ${sit.cls}`}>{sit.label}</span>
        {detalhe && <span className="block text-white/55 text-[11px] font-body mt-1">{detalhe}</span>}
      </div>
      <span className="text-white/75 text-xs md:text-sm font-body"><span className="md:hidden text-white/45">Plano </span>{c.plano ? PLANO[c.plano] : '—'}</span>
      <span className="text-white/75 text-xs md:text-sm font-body text-right md:text-left"><span className="md:hidden text-white/45">Entrou </span>{dataCurta(c.criado_em)}</span>
      <span className="text-white/75 text-xs md:text-sm font-body"><span className="md:hidden text-white/45">Acesso </span>{haQuanto(c.ultimo_acesso)}</span>
      <span className="text-white/75 text-xs md:text-sm font-body text-right tabular-nums" title={`${c.agendamentos_30d} agendamentos criados nos últimos 30 dias · ${c.clientes} clientes cadastrados`}>
        {c.agendamentos_30d} <span className="text-white/45">agend.</span>
        <span className="block text-[11px] text-white/45">{c.clientes} clientes</span>
      </span>
    </li>
  )
}

/**
 * /admin/entrar: login da conta da plataforma. Depois de entrar confere na RPC se a
 * conta é admin; se não for, sai na hora e responde igual a senha errada, pra não
 * confirmar quais contas existem nem que o painel existe.
 */
export function AdminEntrar() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  const entrar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !senha) { setErro('Preencha e-mail e senha.'); return }
    setEnviando(true)
    setErro('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha })
    if (!error) {
      const { error: semAcesso } = await supabase.rpc('platform_admin_overview')
      if (!semAcesso) { navigate('/admin', { replace: true }); return }
      await supabase.auth.signOut()
    }
    setEnviando(false)
    setErro('E-mail ou senha incorretos.')
  }

  useEffect(() => {
    const robots = document.createElement('meta')
    robots.name = 'robots'
    robots.content = 'noindex, nofollow'
    document.head.appendChild(robots)
    return () => robots.remove()
  }, [])

  return (
    <Tela>
    <form onSubmit={entrar} className="max-w-sm mx-auto mt-32 px-6">
      <p className="font-heading text-lg text-amber-400 tracking-wider">BARBERPRO</p>
      <h1 className="font-heading text-3xl tracking-wide text-white mb-1">PAINEL DA PLATAFORMA</h1>
      <p className="text-white/60 text-sm font-body mb-8">Só a conta da Nexio entra aqui.</p>
      <label className="block text-white/70 text-xs font-body mb-1.5" htmlFor="adm-email">E-mail</label>
      <input
        id="adm-email" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)}
        className="w-full mb-4 px-4 py-3 rounded-xl bg-white/[0.04] border border-white/10 text-white text-sm font-body focus:outline-none focus:border-amber-400/60"
      />
      <label className="block text-white/70 text-xs font-body mb-1.5" htmlFor="adm-senha">Senha</label>
      <input
        id="adm-senha" type="password" autoComplete="current-password" value={senha} onChange={e => setSenha(e.target.value)}
        className="w-full mb-5 px-4 py-3 rounded-xl bg-white/[0.04] border border-white/10 text-white text-sm font-body focus:outline-none focus:border-amber-400/60"
      />
      {erro && <p className="text-red-300 text-sm font-body mb-4">{erro}</p>}
      <button
        type="submit" disabled={enviando}
        className="w-full py-3 rounded-xl bg-amber-400 text-black text-sm font-body font-semibold hover:bg-amber-300 disabled:opacity-60 flex items-center justify-center gap-2"
      >
        {enviando && <Loader2 className="w-4 h-4 animate-spin" />} Entrar
      </button>
    </form>
    </Tela>
  )
}
