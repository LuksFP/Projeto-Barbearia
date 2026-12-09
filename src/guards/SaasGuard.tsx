import { useEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useSearchParams, useNavigate } from 'react-router-dom'
import { useSaasAccount } from '@/contexts/SaasAccountContext'

const POLL_INTERVAL_MS = 2000
const POLL_TIMEOUT_MS  = 30000

const SaasGuard = ({ children }: { children: React.ReactNode }) => {
  const { isLoggedIn, hasActivePlan, isLoading, account, refreshAccount } = useSaasAccount()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const isStripeReturn = searchParams.get('checkout') === 'success'
  const isMpReturn = searchParams.get('assinatura') === 'retorno'
  const isCheckoutSuccess = isStripeReturn || isMpReturn

  const [pollTimedOut, setPollTimedOut] = useState(false)
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Inicia polling apenas quando retorna do pagamento sem plano ainda ativo
  useEffect(() => {
    if (!isCheckoutSuccess || hasActivePlan || isLoading) return

    pollingRef.current = setInterval(async () => {
      await refreshAccount()
    }, POLL_INTERVAL_MS)

    timeoutRef.current = setTimeout(() => {
      if (pollingRef.current) clearInterval(pollingRef.current)
      setPollTimedOut(true)
    }, POLL_TIMEOUT_MS)

    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current)
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [isCheckoutSuccess, hasActivePlan, isLoading]) // eslint-disable-line react-hooks/exhaustive-deps

  // Quando plano ativa durante polling → remove ?checkout=success da URL
  useEffect(() => {
    if (isStripeReturn && hasActivePlan) {
      if (pollingRef.current) clearInterval(pollingRef.current)
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
      navigate('/dashboard', { replace: true })
    }
  }, [hasActivePlan, isStripeReturn, navigate])

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-amber-500/30 border-t-amber-500 animate-spin" />
      </div>
    )
  }

  if (!isLoggedIn) {
    return <Navigate to="/entrar" state={{ from: location }} replace />
  }

  // Volta do pagamento: aguarda o webhook ativar o plano antes de redirecionar
  if (isCheckoutSuccess && !hasActivePlan) {
    if (pollTimedOut) {
      return (
        <div className="min-h-screen bg-[#0a0a0a] flex flex-col items-center justify-center gap-4 px-6 text-center">
          <p className="text-white font-heading text-xl tracking-wide">
            {isMpReturn ? 'ASSINATURA EM PROCESSAMENTO' : 'PAGAMENTO RECEBIDO'}
          </p>
          <p className="text-white/50 text-sm font-body max-w-sm">
            {isMpReturn
              ? 'Estamos processando sua assinatura. Pode levar cerca de 1 hora.'
              : 'Estamos processando sua assinatura. Isso pode levar alguns instantes. Recarregue a página ou entre em contato se o problema persistir.'}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-2 px-5 py-2.5 rounded-lg bg-amber-500 text-[#0a0a0a] text-sm font-semibold font-body hover:bg-amber-400 transition-colors"
          >
            Recarregar
          </button>
        </div>
      )
    }
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex flex-col items-center justify-center gap-4">
        <div className="w-8 h-8 rounded-full border-2 border-amber-500/30 border-t-amber-500 animate-spin" />
        <p className="text-white/50 text-sm font-body">{isMpReturn ? 'Consultando sua assinatura…' : 'Confirmando pagamento…'}</p>
      </div>
    )
  }

  if (!hasActivePlan) {
    if (account?.planStatus === 'pending') {
      return <Navigate to={`/pagamento?plano=${account.plan ?? 'pro'}`} state={{ from: location }} replace />
    }
    // Trial expirado: redireciona para planos com flag para exibir mensagem.
    // O cron expire-trials passa a conta pra 'cancelled' com plan = NULL uma hora
    // depois, no máximo; quem já pagou e cancelou mantém o plano preenchido.
    const trialAcabou =
      account?.planStatus === 'trial' ||
      (account?.planStatus === 'cancelled' && !account.plan && !account.cancelAt &&
        !!account.trialEndsAt && new Date(account.trialEndsAt).getTime() <= Date.now())
    if (trialAcabou) {
      return <Navigate to="/planos?trial=expired" state={{ from: location }} replace />
    }
    return <Navigate to="/planos" state={{ from: location }} replace />
  }

  return (
    <>
      {children}
    </>
  )
}

export default SaasGuard
