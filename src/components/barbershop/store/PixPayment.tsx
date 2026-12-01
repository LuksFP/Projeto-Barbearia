// QR Code e copia e cola dentro do site. A tela confere sozinha se o Pix caiu.
import { useEffect, useState } from 'react'
import { Check, Copy, Loader2 } from 'lucide-react'
import { onlinePaymentRepository, type PaymentStatus, type PixCharge } from '@/repositories/onlinePaymentRepository'

interface Props {
  charge: PixCharge
  primary: string
  demo: boolean
  onStatus: (status: PaymentStatus) => void
}

const CHECK_EVERY_MS = 4000

const PixPayment = ({ charge, primary, demo, onStatus }: Props) => {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let alive = true
    const check = () => {
      void onlinePaymentRepository.status(charge.paymentId)
        .then(r => { if (alive && r.status && r.status !== 'pendente') onStatus(r.status) })
        .catch(() => { /* sem rede agora: tenta na próxima */ })
    }
    const timer = window.setInterval(check, CHECK_EVERY_MS)
    // Voltou do app do banco: confere na hora
    document.addEventListener('visibilitychange', check)
    return () => {
      alive = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [charge.paymentId, onStatus])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(charge.qrCode)
      setCopied(true)
    } catch {
      setCopied(false) // o código fica visível pra copiar na mão
    }
  }

  return (
    <div className="text-center space-y-3">
      {charge.qrImage && (
        <img src={`data:image/png;base64,${charge.qrImage}`} alt="QR Code do Pix" className="w-52 h-52 mx-auto rounded-md bg-white p-2" />
      )}
      <p className="text-white/70 text-xs font-body">
        {charge.qrImage ? 'Leia o QR Code no app do banco ou copie o código.' : 'Copie o código e cole no app do banco, em Pix copia e cola.'}
      </p>
      <p className="select-all break-all rounded-md border border-white/10 px-3 py-2 text-left text-white/55 text-[11px] font-mono max-h-20 overflow-y-auto">{charge.qrCode}</p>
      <button type="button" onClick={() => void copy()}
        className="w-full py-3.5 rounded-md font-body font-bold text-sm flex items-center justify-center gap-2"
        style={{ backgroundColor: primary, color: '#0a0a0a' }}>
        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
        {copied ? 'Código copiado' : 'Copiar código Pix'}
      </button>
      <p role="status" className="flex items-center justify-center gap-2 text-white/55 text-xs font-body">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />Esperando o pagamento. O código vale 30 minutos.
      </p>
      {demo && (
        <button type="button" onClick={() => { onlinePaymentRepository.demoApprove(charge.paymentId); onStatus('pago') }}
          className="text-white/60 text-xs font-body underline underline-offset-4">
          Demonstração: simular que o Pix caiu
        </button>
      )}
    </div>
  )
}

export default PixPayment
