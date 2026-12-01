// De cada pagamento online: quanto o cliente pagou, quanto ficou com o Mercado
// Pago, quanto com a Nexio (BarberPro) e quanto sobra pra barbearia.
import type { OnlinePayment } from '@/repositories/onlinePaymentRepository'

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const PaymentBreakdown = ({ payment }: { payment: OnlinePayment | undefined }) => {
  if (payment?.status !== 'pago') return null
  const { amount, mpFee, platformFee } = payment
  return (
    <dl className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-body text-white/50 tabular-nums">
      <div className="flex gap-1"><dt>Pago</dt><dd className="text-white/80">{brl(amount)}</dd></div>
      <div className="flex gap-1"><dt>Mercado Pago</dt><dd className="text-white/80">{mpFee === null ? 'aguardando' : `− ${brl(mpFee)}`}</dd></div>
      <div className="flex gap-1"><dt>Nexio (BarberPro)</dt><dd className="text-white/80">− {brl(platformFee)}</dd></div>
      {mpFee !== null && (
        <div className="flex gap-1"><dt>Fica pra barbearia</dt><dd className="text-emerald-300">{brl(amount - mpFee - platformFee)}</dd></div>
      )}
    </dl>
  )
}

export default PaymentBreakdown
