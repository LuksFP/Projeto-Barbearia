// Página de callback do OAuth (Google).
// O Supabase volta pra cá depois do login; /auth/callback?plano=… vem do botão
// "Cadastrar com Google". Quem decide o destino é afterOAuth (src/lib/oauthRedirect.ts).

import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { saasAccountRepository } from '@/repositories/saasAccountRepository'
import { afterOAuth, asPlan } from '@/lib/oauthRedirect'

const AuthCallback = () => {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const plano = asPlan(params.get('plano'))

  useEffect(() => {
    const handle = async () => {
      // O Supabase troca o code/hash por uma sessão automaticamente
      const { data: { session }, error } = await supabase.auth.getSession()
      if (error || !session) {
        navigate(afterOAuth({ hasSession: false, account: null, isMember: false, plano }), { replace: true })
        return
      }

      const row = await saasAccountRepository.getByUserId(session.user.id)
      let isMember = false
      if (!row) {
        const { data, error: memberErr } = await supabase.rpc('my_barbershop_ids')
        if (memberErr) {
          // Sem saber se é da equipe, não cria barbearia à toa
          navigate('/entrar?erro=oauth', { replace: true })
          return
        }
        isMember = (data ?? []).length > 0
      }

      navigate(afterOAuth({
        hasSession: true,
        account: row ? { status: row.plan_status ?? '', plan: row.plan } : null,
        isMember,
        plano,
      }), { replace: true })
    }

    void handle()
  }, [navigate, plano])

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
        <p className="text-white/40 text-sm font-body">Entrando...</p>
      </div>
    </div>
  )
}

export default AuthCallback
