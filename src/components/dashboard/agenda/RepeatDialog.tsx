// "Repetir" (cliente fixo): toda semana no mesmo dia e hora, mostra as
// primeiras datas. Fica fixo até "Parar" na tela de Clientes fixos.
import { useMemo, useState } from 'react'
import { Loader2, Repeat } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { fixedAheadCount, seriesDates } from '@/lib/recurrence'
import type { BarbershopAppointment } from '@/types/tenant'

interface Props {
  apt: BarbershopAppointment | null
  onClose: () => void
  onConfirm: (apt: BarbershopAppointment, everyDays: number, dates: string[]) => Promise<void>
}

const fmt = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }).replace('.', '')

const RepeatDialog = ({ apt, onClose, onConfirm }: Props) => {
  // Fixo é sempre toda semana, até "Parar"
  const every = 7
  const [saving, setSaving] = useState(false)
  // A partir de amanhã: hoje o horário pode já ter passado
  const dates = useMemo(() => (apt ? seriesDates(apt.date, every, fixedAheadCount(every), new Date(Date.now() + 86_400_000).toLocaleDateString('sv-SE')) : []), [apt, every])

  const confirm = async () => {
    if (!apt) return
    setSaving(true)
    try { await onConfirm(apt, every, dates) } finally { setSaving(false) }
  }

  return (
    <Dialog open={!!apt} onOpenChange={o => { if (!o && !saving) onClose() }}>
      <DialogContent className="bg-[#141414] border-[#2a2a2a] text-white max-w-md">
        <DialogTitle className="font-body text-lg flex items-center gap-2"><Repeat className="w-4 h-4 text-amber-400" />Cliente fixo</DialogTitle>
        <DialogDescription className="text-white/60 text-sm font-body">
          {apt ? <>Repete o horário de <b className="text-white/85">{apt.clientName}</b> às {apt.time} com {apt.barberName}.</> : null}
        </DialogDescription>

        <div className="space-y-4 mt-2">
          <p className="rounded-md border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-amber-200/85 text-xs font-body leading-relaxed">
            Toda semana, no mesmo dia e hora, sem data pra acabar, até você tocar em <b>Parar</b> em Clientes fixos. As próximas datas entram na Agenda sozinhas.
          </p>
          <div>
            <p className="text-white/55 text-xs font-body mb-1.5">Já entram na Agenda</p>
            <p className="text-white/80 text-sm font-body leading-relaxed">{dates.map(fmt).join(' · ')} <span className="text-white/45">e assim por diante</span></p>
            <p className="text-white/45 text-xs font-body mt-2">Data que bater com outro horário ou cair fora do expediente é pulada.</p>
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-4">
          <button type="button" onClick={onClose} disabled={saving} className="px-3 py-2 rounded-md text-sm font-body text-white/60 hover:text-white">Cancelar</button>
          <button type="button" onClick={() => void confirm()} disabled={saving || !apt}
            className="flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold font-body bg-amber-500 text-black hover:bg-amber-400 disabled:opacity-50">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}Deixar fixo
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default RepeatDialog
