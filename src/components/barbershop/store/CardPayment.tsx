// Formulário de cartão do próprio Mercado Pago (Card Payment Brick) dentro do
// site. Os campos do cartão são do MP: daqui só sai o token.
import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { onlinePaymentRepository, type PaymentStatus, type PayTarget } from '@/repositories/onlinePaymentRepository'

interface BrickData {
  token: string
  payment_method_id: string
  installments: number
  issuer_id?: string
  payer?: { email?: string; identification?: { type?: string; number?: string } }
}
interface BrickController { unmount: () => void }
interface MpInstance {
  bricks: () => { create: (kind: 'cardPayment', containerId: string, settings: unknown) => Promise<BrickController> }
}
declare global {
  interface Window { MercadoPago?: new (publicKey: string, options: { locale: string }) => MpInstance }
}

const SDK_URL = 'https://sdk.mercadopago.com/js/v2'
let sdk: Promise<void> | null = null
const loadSdk = () => {
  sdk ??= new Promise<void>((resolve, reject) => {
    if (window.MercadoPago) return resolve()
    const el = document.createElement('script')
    el.src = SDK_URL
    el.onload = () => resolve()
    el.onerror = () => { sdk = null; el.remove(); reject(new Error('Não deu pra carregar o formulário do cartão.')) }
    document.head.appendChild(el)
  })
  return sdk
}

interface Props {
  target: PayTarget
  onStatus: (status: PaymentStatus) => void
}

const CardPayment = ({ target, onStatus }: Props) => {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const containerId = `mp-card-${target.orderId ?? target.appointmentId}`
  // O Brick é criado uma vez; os dados atuais entram por referência
  const latest = useRef({ target, onStatus })
  latest.current = { target, onStatus }

  useEffect(() => {
    let alive = true
    let controller: BrickController | null = null
    void (async () => {
      try {
        const [config] = await Promise.all([onlinePaymentRepository.cardConfig(latest.current.target), loadSdk()])
        if (!alive || !window.MercadoPago) return
        const mp = new window.MercadoPago(config.publicKey, { locale: 'pt-BR' })
        const made = await mp.bricks().create('cardPayment', containerId, {
          initialization: { amount: config.amount },
          customization: { paymentMethods: { maxInstallments: 3 }, visual: { style: { theme: 'dark' } } },
          callbacks: {
            onReady: () => { if (alive) setLoading(false) },
            onError: (e: unknown) => console.error('card brick', e),
            // O Brick espera a Promise: rejeitar libera o botão pra tentar de novo
            onSubmit: async (data: BrickData) => {
              setError('')
              try {
                const result = await onlinePaymentRepository.payCard(latest.current.target, data.payer?.email ?? '', {
                  token: data.token,
                  paymentMethodId: data.payment_method_id,
                  installments: data.installments,
                  issuerId: data.issuer_id,
                  docType: data.payer?.identification?.type,
                  docNumber: data.payer?.identification?.number,
                })
                latest.current.onStatus(result.status)
              } catch (err: unknown) {
                setError(err instanceof Error ? err.message : 'Não deu pra pagar com esse cartão.')
                throw err
              }
            },
          },
        })
        if (alive) controller = made
        else made.unmount()
      } catch (err: unknown) {
        if (alive) { setError(err instanceof Error ? err.message : 'Cartão indisponível agora.'); setLoading(false) }
      }
    })()
    return () => { alive = false; controller?.unmount() }
  }, [containerId])

  return (
    <div>
      {loading && <p className="flex items-center justify-center gap-2 py-4 text-white/55 text-xs font-body"><Loader2 className="w-4 h-4 animate-spin" />Abrindo o formulário do cartão…</p>}
      <div id={containerId} />
      {error && <p role="alert" className="text-red-300 text-sm font-body mt-2 text-center">{error}</p>}
    </div>
  )
}

export default CardPayment
