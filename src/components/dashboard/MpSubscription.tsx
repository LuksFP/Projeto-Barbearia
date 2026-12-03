// Assinatura pelo Mercado Pago: assinar, trocar cartão e cancelar.
// Usado em /pagamento e em /dashboard/assinatura. Nenhum preço sai daqui: o
// servidor define o valor, e o plano só libera pelo webhook.

import { useState } from 'react'
import { CreditCard, ExternalLink, Loader2 } from 'lucide-react'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useSaasAccount } from '@/contexts/SaasAccountContext'
import { isDemoMode } from '@/lib/demo'
import { callBilling } from '@/lib/billingApi'
import { PLAN_NAME, SAAS_PLANS, type SaasPlan } from '@/types/saas'

const money = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`
const day = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })

const PRIMARY = 'flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-amber-500 text-[#0a0a0a] font-semibold text-sm font-body hover:bg-amber-400 transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
const SECONDARY = 'flex items-center justify-center gap-2 w-full py-3 rounded-xl border border-[#333] text-white/85 text-sm font-body hover:border-amber-500/50 hover:text-amber-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

interface Props {
  /** Plano que será assinado, quando ainda não há assinatura viva. */
  plan: SaasPlan
  /** O dono acabou de voltar da página do Mercado Pago. */
  returned?: boolean
}

const MpSubscription = ({ plan, returned = false }: Props) => {
  const { account, accessToken, refreshAccount } = useSaasAccount()
  const [email, setEmail] = useState(account?.mpPayerEmail ?? account?.email ?? '')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [confirmCancel, setConfirmCancel] = useState(false)

  if (!account) return null

  const status = account.planStatus
  const running = account.hasMpSubscription && (status === 'active' || status === 'past_due')
  const waiting = account.hasMpSubscription && !!account.mpPendingPlan && !account.mpPaidAt && status !== 'active'
  const chosen = SAAS_PLANS.find(p => p.id === plan) ?? SAAS_PLANS[1]
  const startsLater = status === 'cancelling' && account.cancelAt ? account.cancelAt : null
  // No teste grátis a primeira cobrança fica pro fim dele (o servidor manda essa
  // data pro Mercado Pago quando falta pelo menos 1 hora).
  const trialStarts = status === 'trial' && account.trialEndsAt
    && Date.parse(account.trialEndsAt) - Date.now() >= 3_600_000 ? account.trialEndsAt : null
  const authorizedInTrial = status === 'trial' && account.hasMpSubscription
    && !!account.mpAuthorizedAt && !!account.mpPendingPlan && !account.mpPaidAt
  const scheduled = status === 'active' && account.mpPendingPlan ? account.mpPendingPlan : null

  const run = async (key: string, task: () => Promise<void>) => {
    if (isDemoMode()) { setError('Pagamento não disponível no modo demo.'); return }
    if (!accessToken) { setError('Sessão expirada. Entre de novo.'); return }
    setError('')
    setBusy(key)
    try {
      await task()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Não deu certo. Tente de novo.')
    }
    setBusy(null)
  }

  const subscribe = () => run('subscribe', async () => {
    const { url } = await callBilling('billing-mp-subscribe', accessToken!, { plan: chosen.id, payerEmail: email })
    window.location.href = url!
  })
  const changeCard = () => run('card', async () => {
    const { url } = await callBilling('billing-mp-manage', accessToken!, { action: 'card' })
    window.location.href = url!
  })
  const manage = (key: string, body: Record<string, string>) => run(key, async () => {
    await callBilling('billing-mp-manage', accessToken!, { action: key, ...body })
    await refreshAccount()
  })

  const spinner = <Loader2 className="w-4 h-4 animate-spin" />

  return (
    <div className="space-y-3 text-left">
      {waiting && !authorizedInTrial && (
        <p role="status" className="p-3 rounded-xl bg-amber-500/[0.06] border border-amber-500/20 text-amber-200 text-sm font-body">
          {returned && trialStarts
            ? `Recebemos sua assinatura. Quando o Mercado Pago confirmar, a primeira cobrança fica marcada para ${day(trialStarts)}, quando acaba o teste grátis.`
            : returned
            ? 'Estamos processando sua assinatura. Pode levar cerca de 1 hora.'
            : 'Há uma assinatura aguardando pagamento. Se você já pagou, pode levar cerca de 1 hora. Se não terminou, assine de novo.'}
        </p>
      )}

      {returned && status === 'active' && account.mpPaidAt && !account.mpPendingPlan && (
        <p role="status" className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-sm font-body">
          Pagamento confirmado. Sua assinatura está ativa.
        </p>
      )}

      {scheduled && (
        <div className="p-3 rounded-xl border border-[#2a2a2a] space-y-2">
          <p className="text-white/75 text-sm font-body">
            Troca agendada para o {PLAN_NAME[scheduled]}. Ela vale quando a próxima cobrança, já no valor dele, for aprovada.
          </p>
          {account.plan && (
            <button type="button" className="text-amber-400 text-sm font-body underline underline-offset-4 disabled:opacity-50"
              disabled={busy !== null} onClick={() => manage('change', { plan: account.plan! })}>
              {busy === 'change' ? 'Salvando…' : `Continuar no ${PLAN_NAME[account.plan]}`}
            </button>
          )}
        </div>
      )}

      {running ? (
        <>
          <button type="button" className={PRIMARY} disabled={busy !== null} onClick={changeCard}>
            {busy === 'card' ? spinner : <><CreditCard className="w-4 h-4" /> Trocar cartão</>}
          </button>
          <button type="button" className={SECONDARY} disabled={busy !== null} onClick={() => setConfirmCancel(true)}>
            {busy === 'cancel' ? spinner : 'Cancelar assinatura'}
          </button>
          <p className="text-white/70 text-xs font-body text-center">Trocar cartão abre a página do Mercado Pago.</p>
        </>
      ) : authorizedInTrial ? (
        <div className="p-4 rounded-xl bg-emerald-500/[0.07] border border-emerald-500/20 space-y-2">
          <p role="status" className="text-emerald-200 text-sm font-body">
            Assinatura do {PLAN_NAME[account.mpPendingPlan!]} feita.
            {account.trialEndsAt
              ? ` Seu teste grátis segue até ${day(account.trialEndsAt)} e a primeira cobrança é nesse dia. Até lá nada é cobrado.`
              : ' A primeira cobrança vem quando o teste grátis acabar.'}
          </p>
          <button type="button" className="text-white/70 text-xs font-body underline underline-offset-4 disabled:opacity-50"
            disabled={busy !== null} onClick={() => manage('cancel', {})}>
            {busy === 'cancel' ? 'Cancelando…' : 'Desistir da assinatura'}
          </button>
        </div>
      ) : (
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); void subscribe() }}>
          <label className="block space-y-1.5">
            <span className="text-white/75 text-sm font-body">E-mail da sua conta Mercado Pago</span>
            <input
              type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}
              className="w-full rounded-lg bg-[#0f0f0f] border border-[#2a2a2a] px-3 py-2.5 text-base sm:text-sm text-white font-body outline-none focus:border-amber-500/60"
            />
            <span className="block text-white/70 text-xs font-body">
              Pague com a conta desse e-mail. Com outro, o Mercado Pago recusa.
            </span>
          </label>
          <button type="submit" className={PRIMARY} disabled={busy !== null}>
            {busy === 'subscribe' ? spinner : <>Assinar o {chosen.name}, {money(chosen.price)}/mês <ExternalLink className="w-3.5 h-3.5 opacity-60" /></>}
          </button>
          <p className="text-white/70 text-xs font-body text-center">
            {startsLater
              ? `A primeira cobrança fica para ${day(startsLater)}, quando termina o período que você já pagou.`
              : trialStarts
              ? `A primeira cobrança fica para ${day(trialStarts)}, quando acaba o teste grátis. Até lá nada é cobrado.`
              : 'A cobrança é feita na hora. O plano libera quando o Mercado Pago confirmar.'}
          </p>
          {waiting && (
            <button type="button" className="block mx-auto text-white/70 text-xs font-body underline underline-offset-4"
              disabled={busy !== null} onClick={() => manage('cancel', {})}>
              Desistir da assinatura pendente
            </button>
          )}
        </form>
      )}

      {error && <p role="alert" className="text-red-400 text-sm font-body text-center">{error}</p>}

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent className="bg-[#141414] border-[#2a2a2a] text-white">
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar a assinatura?</AlertDialogTitle>
            <AlertDialogDescription className="text-white/65">
              {status === 'past_due'
                ? 'Há um pagamento pendente, então o acesso ao painel termina agora.'
                : 'As cobranças param. O acesso continua até a data da próxima cobrança.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-transparent border-[#333] text-white">Manter assinatura</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 hover:bg-red-500 text-white" onClick={() => void manage('cancel', {})}>
              Cancelar assinatura
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

export default MpSubscription
