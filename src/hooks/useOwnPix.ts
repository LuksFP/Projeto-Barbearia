import { useCallback, useEffect, useMemo, useState } from 'react'
import { ownPixRepository, type OwnPixCharge } from '@/repositories/ownPixRepository'
import { toast } from '@/hooks/use-toast'

/** Painel: Pix na chave própria, por pedido e por horário. `refresh` recarrega quando muda. */
export function useOwnPix(barbershopId: string | undefined, refresh: unknown) {
  const [list, setList] = useState<OwnPixCharge[]>([])

  useEffect(() => {
    if (!barbershopId) return
    let alive = true
    ownPixRepository.listForShop(barbershopId)
      .then(l => { if (alive) setList(l) })
      .catch(() => { /* sem a lista, o painel segue normal */ })
    return () => { alive = false }
  }, [barbershopId, refresh])

  const maps = useMemo(() => ({
    byOrder: new Map(list.flatMap(c => (c.orderId ? [[c.orderId, c] as const] : []))),
    byAppointment: new Map(list.flatMap(c => (c.appointmentId ? [[c.appointmentId, c] as const] : []))),
  }), [list])

  const setConfirmed = useCallback(async (id: string, confirmed: boolean) => {
    try {
      await ownPixRepository.setConfirmed(id, confirmed)
      setList(l => l.map(c => (c.id === id ? { ...c, confirmed } : c)))
    } catch {
      toast({ title: 'Não deu pra salvar. Tente de novo.', variant: 'destructive' })
    }
  }, [])

  return { ...maps, size: list.length, setConfirmed }
}
