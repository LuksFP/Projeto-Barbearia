// Como pagar, no site da barbearia, depois de agendar (corte + "Leve junto"
// num checkout só) ou de reservar pela sacola: Pix, cartão de crédito (os dois
// pelo Mercado Pago, o único gateway) ou pagar no local. Só aparece se a barbearia conectou o Mercado Pago e
// deixou ligado; senão não renderiza nada e tudo segue pago na barbearia.
// O painel mostra a escolha: quem pagou online e quem paga no local.
import { useEffect, useState } from 'react'
import { Loader2, QrCode, CreditCard, Store, Check } from 'lucide-react'
import { onlinePaymentRepository } from '@/repositories/onlinePaymentRepository'
import { isRealBarbershopId } from '@/lib/placeOrder'

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

type Choice = 'pix' | 'card' | 'shop'

interface Props {
  barbershopId: string
  slug: string
  phone: string
  primary: string
  appointmentId?: string
  orderId?: string
  /** Total mostrado no botão (o cobrado sai do banco) */
  amount: number
  /** Onde paga quem não pagar agora: "na retirada" / "na barbearia" */
  laterHint: string
}

const PayOnline = ({ barbershopId, slug, phone, primary, appointmentId, orderId, amount, laterHint }: Props) => {
  const [available, setAvailable] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [local, setLocal] = useState(false)
  // Nada marcado de saída: quem escolhe é o cliente
  const [choice, setChoice] = useState<Choice | null>(null)

  useEffect(() => {
    let alive = true
    void onlinePaymentRepository.paysOnline(barbershopId).then(ok => { if (alive) setAvailable(ok) })
    return () => { alive = false }
  }, [barbershopId])

  if (!available || amount <= 0 || (!appointmentId && !orderId)) return null

  const proceed = async () => {
    if (!choice) return
    if (choice === 'shop') { setError(''); setLocal(true); return }
    setBusy(true)
    setError('')
    try {
      await onlinePaymentRepository.startCheckout({ barbershopId, slug, phone, appointmentId, orderId, amount, method: choice })
      // sucesso = o navegador já está indo pro Mercado Pago
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Não deu pra abrir o pagamento agora.')
      setBusy(false)
    }
  }

  const demo = !isRealBarbershopId(barbershopId)

  if (local) {
    return (
      <div className="mt-5 border-t border-white/10 pt-5 text-center">
        <p className="flex items-center justify-center gap-2 text-white/80 text-sm font-body">
          <Check className="w-4 h-4" style={{ color: primary }} />Combinado: você paga {laterHint}.
        </p>
        <button type="button" onClick={() => setLocal(false)} className="mt-2 text-white/45 text-xs font-body underline underline-offset-4 hover:text-white/70">
          Mudei de ideia, quero escolher de novo
        </button>
      </div>
    )
  }

  const options = [
    { id: 'pix', label: 'Pix', Icon: QrCode },
    { id: 'card', label: 'Cartão de crédito', Icon: CreditCard },
    { id: 'shop', label: `Pagar ${laterHint}`, Icon: Store },
  ] as const

  return (
    <div className="mt-5 text-left border-t border-white/10 pt-5">
      <fieldset disabled={busy}>
        <legend className="w-full text-center text-white/80 text-sm font-body mb-3">
          Como você quer pagar {brl(amount)}?
        </legend>
        <div className="grid gap-2">
          {options.map(({ id, label, Icon }) => (
            <label key={id}
              className={`flex items-center gap-3 rounded-md border px-3.5 py-3 cursor-pointer text-sm font-body text-white/90 ${choice === id ? '' : 'border-white/15 hover:border-white/30'}`}
              style={choice === id ? { borderColor: primary } : undefined}>
              <input type="radio" name={`pay-${orderId ?? appointmentId}`} value={id} checked={choice === id}
                onChange={() => setChoice(id)} className="w-4 h-4 shrink-0" style={{ accentColor: primary }} />
              <Icon className="w-4 h-4 shrink-0 text-white/60" aria-hidden />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="button" onClick={() => void proceed()} disabled={!choice || busy}
        className="mt-3 w-full py-3.5 rounded-md font-body font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
        style={{ backgroundColor: primary, color: '#0a0a0a' }}>
        {busy && <Loader2 className="w-4 h-4 animate-spin" />}
        Continuar
      </button>
      <p className="text-white/45 text-xs font-body mt-2 text-center">
        {demo ? 'Demonstração: o pagamento é simulado.' : 'Pix e cartão são pagos na página do Mercado Pago.'}
      </p>
      {error && <p role="alert" className="text-red-300 text-sm font-body mt-2 text-center">{error}</p>}
    </div>
  )
}

export default PayOnline
