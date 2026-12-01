// Como pagar, no site da barbearia, depois de agendar (corte + "Leve junto"
// numa cobrança só) ou de reservar pela sacola: Pix (QR e copia e cola), cartão
// (os dois sem sair do site, pelo Mercado Pago) ou no local. Sem Mercado Pago,
// a barbearia que cadastrou a própria chave oferece Pix (conferido na mão) ou
// local. Sem nenhum dos dois não renderiza nada e tudo é pago na barbearia.
// O painel mostra a escolha: quem pagou online e quem paga no local.
import { useCallback, useState } from 'react'
import { Loader2, QrCode, CreditCard, Store, Check } from 'lucide-react'
import { onlinePaymentRepository, type PaymentStatus, type PixCharge } from '@/repositories/onlinePaymentRepository'
import PixPayment from './PixPayment'
import OwnPixPayment from './OwnPixPayment'
import { ownPixRepository, type OwnPixCode } from '@/repositories/ownPixRepository'
import { useShopPayMode } from '@/hooks/useShopPayMode'
import CardPayment from './CardPayment'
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

const PayOnline = ({ barbershopId, phone, primary, appointmentId, orderId, amount, laterHint }: Props) => {
  const mode = useShopPayMode(barbershopId)
  const [ownPix, setOwnPix] = useState<OwnPixCode | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [local, setLocal] = useState(false)
  // Nada marcado de saída: quem escolhe é o cliente
  const [choice, setChoice] = useState<Choice | null>(null)
  const [email, setEmail] = useState('')
  const [pix, setPix] = useState<PixCharge | null>(null)
  const [cardOpen, setCardOpen] = useState(false)
  const [result, setResult] = useState<PaymentStatus | null>(null)

  // Estável: o Pix confere o status num intervalo que depende desta função
  const onStatus = useCallback((status: PaymentStatus) => {
    setResult(status)
    setPix(null)
    setCardOpen(false)
  }, [])

  if (!mode || amount <= 0 || (!appointmentId && !orderId)) return null

  const target = { barbershopId, phone, appointmentId, orderId, amount }
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
  const ready = choice !== null && (mode !== 'mp' || choice !== 'pix' || emailOk)

  const proceed = async () => {
    if (!ready) return
    setError('')
    setResult(null)
    if (choice === 'shop') { setLocal(true); return }
    if (choice === 'card') { setCardOpen(true); return }
    setBusy(true)
    try {
      if (mode === 'key') setOwnPix(await ownPixRepository.createCharge(target))
      else setPix(await onlinePaymentRepository.createPix(target, email.trim()))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Não deu pra gerar o Pix agora.')
    } finally {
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

  if (result === 'pago') {
    return (
      <p role="status" className="mt-5 border-t border-white/10 pt-5 flex items-center justify-center gap-2 text-white text-sm font-body font-semibold">
        <Check className="w-5 h-5" style={{ color: primary }} />Pagamento confirmado: {brl(amount)}
      </p>
    )
  }

  if (ownPix) {
    return (
      <div className="mt-5 border-t border-white/10 pt-5">
        <p className="text-white/80 text-sm font-body text-center mb-3">Pix · {brl(ownPix.amount)}</p>
        <OwnPixPayment code={ownPix} primary={primary} demo={demo} />
        <button type="button" onClick={() => setOwnPix(null)}
          className="mt-4 w-full text-center text-white/55 text-xs font-body underline underline-offset-4">
          Escolher outra forma de pagar
        </button>
      </div>
    )
  }

  if (pix || cardOpen) {
    return (
      <div className="mt-5 border-t border-white/10 pt-5">
        <p className="text-white/80 text-sm font-body text-center mb-3">{pix ? 'Pix' : 'Cartão'} · {brl(amount)}</p>
        {pix ? (
          <PixPayment charge={pix} primary={primary} demo={demo} onStatus={onStatus} />
        ) : demo ? (
          <div className="text-center">
            <p className="text-white/60 text-xs font-body mb-3">Aqui abre o formulário de cartão do Mercado Pago. Na demonstração nenhum dado de cartão é pedido.</p>
            <button type="button" onClick={() => { onlinePaymentRepository.demoCard(target); onStatus('pago') }}
              className="w-full py-3.5 rounded-md font-body font-bold text-sm" style={{ backgroundColor: primary, color: '#0a0a0a' }}>
              Simular cartão aprovado
            </button>
          </div>
        ) : (
          <CardPayment target={target} onStatus={onStatus} />
        )}
        <button type="button" onClick={() => { setPix(null); setCardOpen(false) }}
          className="mt-4 w-full text-center text-white/55 text-xs font-body underline underline-offset-4">
          Escolher outra forma de pagar
        </button>
      </div>
    )
  }

  const options = [
    { id: 'pix', label: 'Pix', Icon: QrCode },
    { id: 'card', label: 'Cartão', Icon: CreditCard },
    { id: 'shop', label: `Pagar ${laterHint}`, Icon: Store },
  ].filter(o => mode === 'mp' || o.id !== 'card') as { id: Choice; label: string; Icon: typeof QrCode }[]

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
      {mode === 'mp' && choice === 'pix' && (
        <label className="block mt-3">
          <span className="block text-white/60 text-xs font-body mb-1.5">Seu e-mail (o Mercado Pago exige no Pix)</span>
          <input type="email" inputMode="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}
            className="w-full bg-[#161616] border border-[#262626] rounded-md px-4 py-3 text-white text-base sm:text-sm font-body focus:outline-none focus:border-[#444]" />
        </label>
      )}
      <button type="button" onClick={() => void proceed()} disabled={!ready || busy}
        className="mt-3 w-full py-3.5 rounded-md font-body font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
        style={{ backgroundColor: primary, color: '#0a0a0a' }}>
        {busy && <Loader2 className="w-4 h-4 animate-spin" />}
        Continuar
      </button>
      <p className="text-white/45 text-xs font-body mt-2 text-center">
        {demo ? 'Demonstração: o pagamento é simulado.' : mode === 'mp' ? 'Pix e cartão processados pelo Mercado Pago.' : 'O Pix vai direto pra barbearia.'}
      </p>
      {(error || result === 'recusado') && <p role="alert" className="text-red-300 text-sm font-body mt-2 text-center">{error || 'Pagamento recusado ou vencido. Tente de novo ou escolha outra forma.'}</p>}
      {result === 'pendente' && <p role="status" className="text-amber-300 text-sm font-body mt-2 text-center">Pagamento em análise no Mercado Pago. Não pague de novo.</p>}
    </div>
  )
}

export default PayOnline
