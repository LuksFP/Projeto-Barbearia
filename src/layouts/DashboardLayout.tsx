// Layout do dashboard da barbearia — sidebar + área de conteúdo
// Representa a operação diária de UMA barbearia por vez (multi-tenant)

import { useState, useEffect } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  UserCheck,
  Scissors,
  Crown,
  Settings,
  Menu,
  LogOut,
  ChevronDown,
  Scissors as ScissorsIcon,
  Paintbrush2,
  CreditCard,
  BarChart2,
  Clock,
  BellRing,
  UserPlus,
  Lightbulb,
  ShoppingBag,
  Repeat,
  CalendarOff,
} from 'lucide-react'
import { useTenant } from '@/contexts/TenantContext'
import { useSaasAccount } from '@/contexts/SaasAccountContext'
import FeatureAnnouncementModal from '@/components/FeatureAnnouncementModal'
import { useAppointmentsLive } from '@/hooks/useAppointmentsLive'
import { toast } from '@/hooks/use-toast'
import BookingAlertToggle from '@/components/dashboard/BookingAlertToggle'
import InstallAppButton from '@/components/dashboard/InstallAppButton'
import { alertNewBooking, listenPushWhileOpen, notifyPermission, readAlertPrefs, unlockAudio, warmUpNotifications } from '@/lib/bookingAlert'
import { enablePush } from '@/lib/push'
import { usePlanGates } from '@/hooks/usePlanGates'
import { ProBadge } from '@/components/dashboard/ProUpsell'
import { clearDemoSession, getDemoPlan, getDemoAppointments, isDemoMode } from '@/lib/demo'
import { appointmentRepository } from '@/repositories/appointmentRepository'
import { topUpDemoFixed } from '@/lib/fixedClients'

const navItems = [
  { to: '/dashboard', label: 'Visão Geral', icon: LayoutDashboard, end: true },
  { to: '/dashboard/agenda', label: 'Agenda', icon: CalendarDays },
  { to: '/dashboard/fixos', label: 'Clientes fixos', icon: Repeat },
  { to: '/dashboard/folgas', label: 'Folgas e bloqueios', icon: CalendarOff },
  { to: '/dashboard/lembretes', label: 'Lembretes', icon: BellRing },
  { to: '/dashboard/equipe', label: 'Equipe', icon: UserCheck },
  { to: '/dashboard/clientes', label: 'Clientes', icon: Users },
  { to: '/dashboard/reativar', label: 'Reativação', icon: UserPlus },
  { to: '/dashboard/servicos', label: 'Serviços', icon: Scissors },
  { to: '/dashboard/loja', label: 'Loja', icon: ShoppingBag },
  { to: '/dashboard/clube', label: 'Clube VIP', icon: Crown, pro: true },
  { to: '/dashboard/financeiro', label: 'Financeiro', icon: BarChart2 },
  { to: '/dashboard/personalizar', label: 'Personalizar', icon: Paintbrush2 },
  { to: '/dashboard/configuracoes', label: 'Configurações', icon: Settings },
  { to: '/dashboard/assinatura', label: 'Assinatura', icon: CreditCard },
  { to: '/dashboard/sugestoes', label: 'Sugestões', icon: Lightbulb },
]

const ROLE_LABELS: Record<string, string> = {
  owner: 'Proprietário',
  admin: 'Administrador',
  barber: 'Barbeiro',
  receptionist: 'Recepcionista',
}

// Componente estável (fora do render do layout) — definir inline fazia a sidebar
// remontar a cada state change e engolir o clique de navegação no celular.
interface SidebarContentProps {
  barbershop: { name: string; city: string; state: string; logoText?: string }
  tenantUser: { name: string } | null
  userRole: string | null
  onNavigate: () => void
  onSignOut: () => void
  /** null no demo: sem usuário real pra receber push. */
  pushBarbershopId: string | null
  /** Básico: Clube (sem clube criado) e avisos no celular levam selo "Pro". */
  clubLocked: boolean
  alertsLocked: boolean
}

const SidebarContent = ({ barbershop, tenantUser, userRole, onNavigate, onSignOut, pushBarbershopId, clubLocked, alertsLocked }: SidebarContentProps) => (
  <div className="flex flex-col h-full">
    {/* Workspace header */}
    <div className="p-5 border-b border-[#1f1f1f]">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-amber-500/[0.15] border border-amber-500/30">
          <ScissorsIcon className="w-4 h-4 text-amber-400" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white truncate font-heading tracking-wide">
            {barbershop.name}
          </p>
          <p className="text-xs text-white/65 font-body truncate">{barbershop.city}, {barbershop.state}</p>
        </div>
        <ChevronDown className="w-4 h-4 text-white/70 ml-auto shrink-0" />
      </div>
    </div>

    {/* Nav */}
    <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto scrollbar-none">
      {navItems.map(item => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-body transition-all ${
              isActive
                ? 'bg-gradient-to-r from-amber-400/[0.13] to-transparent text-amber-300 font-medium shadow-[inset_3px_0_0_0_#C9A84C]'
                : 'text-white/65 hover:text-white/80 hover:bg-white/[0.04]'
            }`
          }
        >
          <item.icon className="w-4 h-4 shrink-0" />
          {item.label}
          {'pro' in item && clubLocked && <ProBadge className="ml-auto opacity-80" />}
        </NavLink>
      ))}
    </nav>

    {/* User section */}
    <div className="p-4 border-t border-[#1f1f1f]">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-8 h-8 rounded-full bg-amber-500/20 flex items-center justify-center shrink-0">
          <span className="text-amber-400 text-xs font-bold font-heading">
            {tenantUser?.name.split(' ').map(n => n[0]).slice(0, 2).join('')}
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-sm text-white font-body truncate">{tenantUser?.name}</p>
          <p className="text-xs text-amber-400 font-body">
            {userRole ? ROLE_LABELS[userRole] : '—'}
          </p>
        </div>
      </div>
      <InstallAppButton />
      <BookingAlertToggle barbershopId={pushBarbershopId} locked={alertsLocked} />
      <button
        onClick={onSignOut}
        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-white/65 hover:text-white/80 hover:bg-white/[0.04] transition-all font-body"
      >
        <LogOut className="w-4 h-4" />
        Sair do painel
      </button>
    </div>
  </div>
)

const DashboardLayout = () => {
  const { barbershop, tenantUser, userRole, isLoading, refreshAppointments, refreshClients } = useTenant()
  const { account } = useSaasAccount()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const demo = isDemoMode()
  const gates = usePlanGates()

  // Fecha o menu sempre que a rota muda — garante que o drawer do celular não
  // fique travado aberto se o clique de fechar se perder no toque.
  // No celular a página inteira rola, então trocar de tela volta pro topo.
  useEffect(() => {
    setSidebarOpen(false)
    window.scrollTo(0, 0)
  }, [location.pathname])

  // O cadastro devolve pro painel quem já está logado — e o demo conta como logado.
  // Por isso sai do demo antes, com carga completa pro contexto reler a sessão.
  const sairDoDemoParaCadastro = () => {
    const plano = getDemoPlan()
    clearDemoSession()
    window.location.assign(plano ? `/registrar?plano=${plano}` : '/registrar')
  }

  // Painel aberto em qualquer aparelho: mantém Visão Geral/Clientes em dia e
  // avisa quando o cliente marca pelo site (booking público entra como 'pending';
  // a agenda interna grava 'confirmed', então não gera aviso duplicado).
  // Navegador só toca som depois de um toque na página: libera o áudio no
  // primeiro toque/clique, pra o aviso de moeda funcionar mesmo sem mexer no sino.
  useEffect(() => {
    warmUpNotifications()
    // Todo toque reativa o áudio: o Android suspende o som quando o app vai
    // pro fundo, e a moeda precisa estar pronta quando o barbeiro volta.
    const unlock = () => unlockAudio()
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    const stopPush = listenPushWhileOpen((title, description) => toast({ title, description }))
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
      stopPush()
    }
  }, [])

  // Clientes fixos: ao abrir o painel, cria os horários que faltam nas próximas
  // semanas, pra o fixo aparecer no dia (Agenda/Lembretes) com o botão de WhatsApp.
  // Os horários novos chegam na Agenda pelo tempo real (useAppointmentsLive).
  useEffect(() => {
    if (!barbershop?.id) return
    if (demo) {
      const plan = getDemoPlan()
      if (plan) topUpDemoFixed(getDemoAppointments(plan), new Date().toLocaleDateString('sv-SE'))
      return
    }
    appointmentRepository.ensureFixed(barbershop.id)
      .then(n => { if (n > 0) void refreshAppointments() })
      .catch(() => { /* sem a migração ou sem rede: os fixos seguem como estão */ })
  }, [barbershop?.id, demo]) // eslint-disable-line react-hooks/exhaustive-deps

  // Aparelho que já ligou os avisos: mantém a inscrição de push salva pra esta
  // barbearia (troca de conta, inscrição renovada pelo navegador etc.).
  const pushBarbershopId = demo ? null : barbershop?.id ?? null
  useEffect(() => {
    if (!pushBarbershopId) return
    if (!readAlertPrefs(gates.alertsLocked).sound || notifyPermission() !== 'granted') return
    void enablePush(pushBarbershopId)
  }, [pushBarbershopId, gates.alertsLocked])

  useAppointmentsLive(barbershop?.id, event => {
    void refreshAppointments()
    if (event.type === 'INSERT') {
      void refreshClients()
      if (event.row.status === 'pending') {
        const [, m, d] = event.row.date.split('-')
        const price = Number(event.row.price)
        const valor = price > 0
          ? ` · ${price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`
          : ''
        const description = `${event.row.client_name} · ${d}/${m} às ${event.row.time.slice(0, 5)} · ${event.row.service_name}${valor}`
        if (alertNewBooking('Parabéns! Novo horário agendado!', description, `agendamento-${event.row.id}`, gates.alertsLocked)) {
          toast({ title: 'Parabéns! Novo horário agendado!', description })
        }
      }
    }
  })

  // Label do trial: dias quando > 24h, horas/minutos quando falta menos de 1 dia.
  // `urgent` deixa o banner vermelho no último dia e diz quando acaba, com hora.
  const trial = (() => {
    if (account?.planStatus !== 'trial' || !account.trialEndsAt) return null
    // Já assinou no teste: a cobrança está marcada pro fim dele, nada pra cobrar aqui.
    if (account.mpAuthorizedAt && account.mpPendingPlan) return null
    const endsAt = new Date(account.trialEndsAt)
    const diffMs = endsAt.getTime() - Date.now()
    if (diffMs <= 0) return null
    const hours = diffMs / (1000 * 60 * 60)
    let label: string
    if (hours >= 24) {
      const days = Math.ceil(hours / 24)
      label = `${days} ${days === 1 ? 'dia' : 'dias'}`
    } else if (hours >= 1) {
      const h = Math.floor(hours)
      label = `${h} ${h === 1 ? 'hora' : 'horas'}`
    } else {
      const mins = Math.max(1, Math.round(diffMs / (1000 * 60)))
      label = `${mins} ${mins === 1 ? 'minuto' : 'minutos'}`
    }
    const hora = endsAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    const hoje = new Date()
    const amanha = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1)
    const mesmoDia = (a: Date, b: Date) => a.toDateString() === b.toDateString()
    const quando = mesmoDia(endsAt, hoje) ? `hoje às ${hora}`
      : mesmoDia(endsAt, amanha) ? `amanhã às ${hora}`
      : `${endsAt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hora}`
    return { label, quando, urgent: hours < 24 }
  })()

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-amber-500/30 border-t-amber-500 animate-spin" />
      </div>
    )
  }

  if (!barbershop) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center text-white/65 font-body">
        Nenhuma barbearia ativa.
      </div>
    )
  }

  const sidebarProps: SidebarContentProps = {
    barbershop,
    tenantUser: tenantUser ?? null,
    userRole: userRole ?? null,
    onNavigate: () => setSidebarOpen(false),
    onSignOut: () => navigate('/'),
    pushBarbershopId,
    clubLocked: !gates.club,
    alertsLocked: gates.alertsLocked,
  }

  return (
    // Celular: quem rola é a própria página (rolagem nativa — no Android uma
    // caixa interna com overflow travava o arrasto e não escondia a barra do
    // Chrome). Desktop: tela fixa com só o conteúdo rolando ao lado do menu.
    <div className="flex min-h-dvh md:h-dvh bg-[#0d0d0d] text-white overflow-x-clip md:overflow-hidden">
      {/* Sidebar desktop */}
      <aside className="hidden md:flex w-60 shrink-0 flex-col bg-[#080808] border-r border-[#1f1f1f]">
        <SidebarContent {...sidebarProps} />
      </aside>

      {/* Sidebar mobile — transição CSS pura (sem AnimatePresence, que travava
          montado ao não conseguir animar a saída de um Fragment). O estado
          controla direto: fechado = fora da tela + sem captura de clique. */}
      <div
        className={`fixed inset-0 z-40 bg-black/60 md:hidden transition-opacity duration-200 ${
          sidebarOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden={!sidebarOpen}
      />
      <aside
        className={`fixed top-0 left-0 bottom-0 z-50 w-60 max-w-[85vw] bg-[#080808] border-r border-[#1f1f1f] md:hidden transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
        }`}
      >
        <SidebarContent {...sidebarProps} />
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 md:overflow-hidden">
        {/* Topbar mobile */}
        <div className="md:hidden sticky top-0 z-30 flex items-center gap-4 px-4 h-14 border-b border-[#1f1f1f] bg-[#080808] shrink-0">
          <button
            onClick={() => setSidebarOpen(true)}
            aria-label="Abrir menu"
            className="w-10 h-10 -ml-2 flex items-center justify-center text-white/75 hover:text-white"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-heading text-lg tracking-wide text-amber-400 truncate min-w-0">{barbershop.logoText}</span>
          <div className="ml-auto shrink-0">
            <BookingAlertToggle barbershopId={pushBarbershopId} locked={gates.alertsLocked} compact />
          </div>
        </div>

        {/* Banner do modo demo: nada aqui sai deste navegador */}
        {demo && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 py-2.5 border-b shrink-0 bg-sky-500/[0.08] border-sky-500/20">
            <p className="text-sm font-body text-sky-200/90 min-w-0">
              <span className="font-semibold">Modo demonstração.</span>{' '}
              O que você mexer fica só neste navegador e some ao fechar — não aparece em outro celular.
            </p>
            <button
              onClick={sairDoDemoParaCadastro}
              className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold font-body bg-sky-400 text-[#0a0a0a] hover:bg-sky-300 transition-colors"
            >
              Criar conta de verdade
            </button>
          </div>
        )}

        {/* Banner de trial */}
        {trial !== null && (
          <div className={`flex items-center justify-between gap-3 px-5 py-2.5 border-b shrink-0 ${
            trial.urgent ? 'bg-red-500/[0.12] border-red-500/25' : 'bg-amber-500/[0.10] border-amber-500/20'
          }`}>
            <div className="flex items-center gap-2 min-w-0">
              <Clock className={`w-4 h-4 shrink-0 ${trial.urgent ? 'text-red-400' : 'text-amber-400'}`} />
              <p className={`text-sm font-body ${trial.urgent ? 'text-red-300' : 'text-amber-300 truncate'}`}>
                {trial.urgent ? (
                  <>Seu teste grátis acaba <span className="font-semibold">{trial.quando}</span>. Depois disso o painel fica bloqueado até você assinar.</>
                ) : (
                  <><span className="font-semibold">{trial.label}</span> restante{trial.label.startsWith('1 ') ? '' : 's'} no teste gratuito, com tudo do Premium liberado</>
                )}
              </p>
            </div>
            <button
              onClick={() => navigate('/dashboard/assinatura')}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold font-body transition-colors ${
                trial.urgent
                  ? 'bg-red-500 text-white hover:bg-red-400'
                  : 'bg-amber-500 text-[#0a0a0a] hover:bg-amber-400'
              }`}
            >
              Assinar agora
            </button>
          </div>
        )}

        {/* Página */}
        <main className="flex-1 min-w-0 overflow-x-clip md:overflow-y-auto md:overflow-x-hidden md:overscroll-y-contain scrollbar-none p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      {/* Aviso de feature nova (uma vez por conta) */}
      <FeatureAnnouncementModal />
    </div>
  )
}

export default DashboardLayout
