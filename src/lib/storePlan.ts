// Loja por plano — o mesmo que o banco faz em 20261109090000_store_settings.sql.
//   Cadastro de produtos: livre em todos os planos
//   Básico  → "Leve junto no dia" com 1 produto
//   Pro     → "Leve junto no dia" com até 3 produtos
//   Premium → loja completa no site + "Leve junto" com os produtos marcados
// As chaves (loja ligada / leve junto ligado) ficam em Configurações.
import type { SaasPlan } from '@/types/saas'

/** Quantos produtos cabem no "Leve junto no dia". null = sem limite.
 *  O catálogo da Loja é livre em todos os planos. */
export function bumpLimit(plan: SaasPlan | null | undefined): number | null {
  if (plan === 'premium') return null
  if (plan === 'pro') return 3
  return 1
}

/** O plano permite loja completa no site. */
export const hasFullStore = (plan: SaasPlan | null | undefined): boolean => plan === 'premium'

interface BumpCandidate { id: string; inBump: boolean; visibleOnSite: boolean; createdAt: string }

/** Os que de fato entram no "Leve junto": mesma ordem e corte de
 *  barbershop_bump_products (marcados e no site, os mais antigos primeiro). */
export function bumpSelection(products: readonly BumpCandidate[], limit: number | null): Set<string> {
  const marked = products
    .filter(p => p.inBump && p.visibleOnSite)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return new Set(marked.slice(0, limit ?? undefined).map(p => p.id))
}
