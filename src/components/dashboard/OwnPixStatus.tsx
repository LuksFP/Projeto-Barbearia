// Pix na chave própria no painel: ninguém avisa quando cai, então a equipe
// confere no banco e confirma aqui.
import { Check } from 'lucide-react'
import type { OwnPixCharge } from '@/repositories/ownPixRepository'

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const OwnPixStatus = ({ charge, onConfirm }: { charge: OwnPixCharge; onConfirm: (id: string, ok: boolean) => void }) => (
  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-2 text-xs font-body">
    {charge.confirmed ? (
      <>
        <span className="flex items-center gap-1 text-sky-300"><Check className="w-3.5 h-3.5" />Pago no Pix · {brl(charge.amount)}</span>
        <button type="button" onClick={() => onConfirm(charge.id, false)} className="text-white/65 underline underline-offset-4 hover:text-white/70">
          Desfazer
        </button>
      </>
    ) : (
      <>
        <span className="text-amber-300">Pix a conferir · {brl(charge.amount)}. Veja no banco se caiu.</span>
        <button type="button" onClick={() => onConfirm(charge.id, true)}
          className="px-2.5 py-1.5 rounded-md border border-sky-400/40 text-sky-200 hover:bg-sky-400/10">
          O Pix caiu
        </button>
      </>
    )}
  </div>
)

export default OwnPixStatus
