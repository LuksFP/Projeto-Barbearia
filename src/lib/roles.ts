import type { BarbershopRole } from '@/types/tenant'

/** Quem é a pessoa logada nesta barbearia. A conta dona manda sempre (mesma
 *  regra de my_admin_barbershop_ids no banco): o card dela na Equipe não rebaixa. */
export function resolveRole({ accountId, shopAccountId, memberRole }: {
  accountId: string | undefined
  shopAccountId: string | null | undefined
  memberRole: BarbershopRole | null
}): BarbershopRole {
  if (accountId && accountId === shopAccountId) return 'owner'
  return memberRole ?? 'owner'
}
