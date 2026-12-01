import { useEffect, useState } from 'react'
import { onlinePaymentRepository } from '@/repositories/onlinePaymentRepository'
import { ownPixRepository } from '@/repositories/ownPixRepository'

/** Como o site da barbearia recebe agora: Mercado Pago (tem preferência), Pix
 *  na chave dela, ou null = só no local. */
export type PayMode = 'mp' | 'key' | null

export function useShopPayMode(barbershopId: string): PayMode {
  const [mode, setMode] = useState<PayMode>(null)
  useEffect(() => {
    let alive = true
    void (async () => {
      const next: PayMode = await onlinePaymentRepository.paysOnline(barbershopId) ? 'mp'
        : await ownPixRepository.shopAccepts(barbershopId) ? 'key' : null
      if (alive) setMode(next)
    })().catch(() => { if (alive) setMode(null) })
    return () => { alive = false }
  }, [barbershopId])
  return mode
}
