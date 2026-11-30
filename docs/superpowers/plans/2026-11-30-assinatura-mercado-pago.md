# Assinatura pelo Mercado Pago Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cobrar a mensalidade do BarberPro pelo Mercado Pago, mantendo o Stripe pronto para volta.

**Architecture:** As regras de estado ficam em um módulo puro, testado em Node. Três Edge Functions fazem só entrada/saída: buscam no MP, chamam as regras e gravam. O front escolhe o provedor por `VITE_SUBS_PROVIDER` e pela assinatura que a conta já tem.

**Tech Stack:** Vite + React + TS, Supabase (Postgres, Edge Functions/Deno), API `/preapproval`, `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-11-30-assinatura-mercado-pago-design.md`

## Global Constraints
- Preços definidos no servidor: basic 19.90, pro 59.90, premium 79.90; BRL; frequência 1 `months`.
- Sem `preapproval_plan`. Secrets: `MP_SUBS_ACCESS_TOKEN` (gravado), `MP_SUBS_WEBHOOK_SECRET` (opcional, ainda não gravado), `APP_URL` (existe).
- Nunca `any`; `catch (e: unknown)`.
- Commits sem `Co-Authored-By`. Sem push, sem deploy, sem migração em produção e sem mudar a Vercel sem ok do usuário.
- Não mexer no código do Stripe nem nas funções `mp-*` de corte/loja além do parâmetro da Task 3.
- Teste em produção só na conta `demo@barberos.io`; nunca na Elegance.
- `npm test` e `npm run build` passam ao fim de cada task.

## Review Focus
1. Aviso antigo chega depois de um novo (recusa antiga após aprovação) → conta continua `active`.
2. Dono cancela e depois chega cobrança aprovada daquela assinatura → não reativa.
3. Duas abas criam duas assinaturas; a antiga é autorizada → cancelada no MP, conta intacta.
4. Reassinatura durante `cancelling` e o cron roda em `cancel_at` antes da cobrança → o vínculo novo sobrevive e a aprovação reativa.
5. Dono clica "assinar" de novo enquanto o cartão está processando → recusa, sem cancelar nem duplicar.

---

### Task 1: Regras de estado

**Files:** Create `supabase/functions/_shared/subscription.ts` (sem import de Deno nem de URL) · Test `tests/subscription.test.ts`

**Interfaces — Produces:**
```ts
export type Plan = 'basic' | 'pro' | 'premium'
export type Status = 'pending' | 'active' | 'trial' | 'past_due' | 'cancelling' | 'cancelled'
export const PLAN_PRICES: Record<Plan, number>
export interface Account {
  plan: Plan | null; status: Status | null
  preapprovalId: string | null; pendingPlan: Plan | null; paidAt: string | null
  cancelAt: string | null; pastDueSince: string | null; stripeSubscriptionId: string | null
}
export type MpEvent =
  | { kind: 'preapproval'; preapprovalId: string; status: 'pending'|'authorized'|'paused'|'cancelled'; nextPaymentDate: string | null }
  | { kind: 'charge'; preapprovalId: string; result: 'approved'|'rejected'|'other'; amount: number; date: string }
export type Email = 'welcome' | 'payment_failed' | 'cancellation'
export type Decision =
  | { action: 'ignore'; reason: string }
  | { action: 'cancel_remote'; preapprovalId: string }
  | { action: 'update'; patch: Partial<Account>; email?: Email }
export function decide(a: Account, e: MpEvent, now: Date): Decision
export function canSubscribe(a: Account, remoteStatus: string | null):
  { ok: true; cancelPrevious: boolean; startDate: string | null } | { ok: false; reason: string }
export function planChange(a: Account, to: Plan):
  { ok: true; amount: number; patch: Partial<Account> } | { ok: false; reason: string }
export function cancelPatch(a: Account, nextPaymentDate: string | null, now: Date): Partial<Account>
```

Regras de `decide`:
- Id diferente de `a.preapprovalId`: evento `preapproval` `authorized` → `cancel_remote`; o resto → `ignore` (cobrança aprovada com id antigo usa `reason: 'cobrança de assinatura antiga'`).
- `charge`: `date` ≤ `paidAt` → ignore. `approved`: valor esperado = preço de `pendingPlan ?? plan`, tolerância 0,009; diferente → ignore. Se status é `cancelling`/`cancelled` e `pendingPlan` é null → ignore. Senão: `plan = pendingPlan ?? plan`, `pendingPlan=null`, `status='active'`, `paidAt=date`, `cancelAt=null`, `pastDueSince=null`; `welcome` só se o status anterior não era `active` nem `past_due`.
- `rejected`: de `active` → `past_due`, `pastDueSince=date`, e-mail `payment_failed`; nos demais → ignore.
- `preapproval cancelled`: sem `paidAt` e com `pendingPlan` → limpa `pendingPlan` e `preapprovalId` (status igual). `past_due` → `cancelled`, `cancelAt=null`. `active` → `cancelPatch`. Ambos com e-mail `cancellation`. Já `cancelling`/`cancelled` → ignore. Outros status de preapproval → ignore.
- `cancelPatch`: tentativa nunca paga → `{pendingPlan:null, preapprovalId:null}`; `past_due` → cancelled; `active` → `cancelling` com `cancelAt` = `nextPaymentDate` se futura, senão `paidAt` + 1 mês (se isso também passou → `cancelled`); sempre `pendingPlan:null`.
- `canSubscribe`: Stripe vivo (id e status active/past_due/cancelling) → recusa. MP `active`/`past_due` com id → recusa. `remoteStatus==='authorized'` e status não é `cancelling` com `pendingPlan` null → recusa ("pagamento em processamento"). `remoteStatus==='pending'` → `cancelPrevious:true`. `startDate` = `cancelAt` quando `cancelling` e futura, senão null.
- `planChange`: exige `active`, `preapprovalId` e `paidAt`. Mesmo plano sem `pendingPlan` → recusa; mesmo plano com `pendingPlan` → desfaz. Preço maior que o atual → `{plan:to, pendingPlan:null}`. Menor → `{pendingPlan:to}`.

- [ ] **Step 1: Testes** — um `test()` por regra acima, com `base: Account` e os valores do spec. Os cinco do Review Focus que cabem aqui, no mínimo:
```ts
test('recusa antiga depois de aprovação não derruba', () => assert.equal(decide({...active, paidAt:'2026-12-05T00:00:00Z'}, {kind:'charge',preapprovalId:'A',result:'rejected',amount:59.9,date:'2026-12-01T00:00:00Z'}, now).action, 'ignore'))
test('cancelada não reativa com cobrança', () => assert.equal(decide({...active, status:'cancelling', cancelAt:'2027-01-05T00:00:00Z'}, {kind:'charge',preapprovalId:'A',result:'approved',amount:59.9,date:'2026-12-20T00:00:00Z'}, now).action, 'ignore'))
test('assinatura antiga autorizada é cancelada', () => assert.deepEqual(decide(active, {kind:'preapproval',preapprovalId:'VELHA',status:'authorized',nextPaymentDate:null}, now), {action:'cancel_remote',preapprovalId:'VELHA'}))
test('reassinatura reativa mesmo depois do cron', () => assert.equal(decide({...active, status:'cancelled', preapprovalId:'B', pendingPlan:'pro', paidAt:null}, {kind:'charge',preapprovalId:'B',result:'approved',amount:59.9,date:'2027-01-05T01:00:00Z'}, now).action, 'update'))
test('assinar de novo durante o processamento é recusado', () => assert.equal(canSubscribe({...trial, preapprovalId:'A', pendingPlan:'pro'}, 'authorized').ok, false))
```
- [ ] **Step 2:** `npm test` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar o módulo.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: regras da assinatura pelo Mercado Pago`.

### Task 2: Migração

**Files:** Create `supabase/migrations/20261130120000_mp_subscription.sql`

**Interfaces — Produces:** em `saas_accounts`: `mp_preapproval_id text unique`, `mp_payer_email text`, `mp_pending_plan text` (check basic/pro/premium), `mp_paid_at timestamptz`; tabela `processed_mp_events(event_key text primary key, processed_at timestamptz not null default now())`, RLS ligada, sem policy, `REVOKE ALL ... FROM anon, authenticated`.

- [ ] **Step 1:** Antes de escrever, comparar com a produção (`pg_get_functiondef`, só leitura) `prevent_billing_field_update` e `nexora_assinaturas`, e `cron.job` para `revoke-cancelled-plans`. Partir da definição da produção.
- [ ] **Step 2:** Escrever: colunas, tabela, trava com as 4 colunas novas, `nexora_assinaturas` com `'pago', a.stripe_subscription_id is not null or a.mp_paid_at is not null`, e o cron reagendado limpando `mp_preapproval_id` **somente quando `mp_pending_plan is null`**.
- [ ] **Step 3:** Ensaiar em Postgres descartável (`initdb` no scratchpad, com stubs de `saas_accounts`, roles, `auth`, `vault`, `cron`). Esperado: aplica sem erro; `UPDATE` das 4 colunas como `authenticated` dá 42501 e como `service_role` passa; o comando do cron preserva o id da linha com `mp_pending_plan` e limpa o da linha sem.
- [ ] **Step 4:** Commit `feat: colunas da assinatura pelo Mercado Pago`.

### Task 3: `billing-mp-subscribe` e `billing-mp-manage`

**Files:** Create `supabase/functions/_shared/mp-subs.ts`, `supabase/functions/billing-mp-subscribe/index.ts`, `supabase/functions/billing-mp-manage/index.ts` · Modify `supabase/functions/_shared/mp.ts` (`webhookSignatureOk(req, dataId, secretName = 'MP_WEBHOOK_SECRET')`)

**Interfaces — Consumes:** Task 1; `mpFetch`, `MpError`; `createAdminClient`, `json`, `err`, `corsHeaders`.
**Produces:** `mp-subs.ts`: `subsToken(): string`, `getPreapproval(id): Promise<Preapproval>` (`{id,status,init_point,external_reference,next_payment_date,auto_recurring:{transaction_amount}}`), `createPreapproval(input)`, `updatePreapproval(id, body)`, `toAccount(row): Account`, `toRow(patch: Partial<Account>): Record<string, unknown>`, `ownAccount(req)` (usuário do JWT → linha de `saas_accounts`).
- Subscribe: body `{plan, payerEmail}` → `{url}`; 400 plano/e-mail inválido, 401, 409 com a razão de `canSubscribe`, 502 erro do MP (sem repassar o corpo). POST: `reason` `BarberPro <Nome>`, `external_reference` = id da conta, `payer_email`, `back_url` `${APP_URL}/dashboard/assinatura?assinatura=retorno`, `status:'pending'`, `auto_recurring` (+ `start_date` quando houver). Grava `mp_preapproval_id`, `mp_payer_email`, `mp_pending_plan`, `mp_paid_at=null`. Se a gravação falhar, cancela a assinatura criada.
- Manage: body `{action:'change', plan}` | `{action:'cancel'}` | `{action:'card'}` → `{success:true}` ou `{url}`. Ordem: MP primeiro, banco depois. `change` envia `reason` e `auto_recurring:{transaction_amount, currency_id:'BRL'}`. `cancel` lê `next_payment_date` **antes** do PUT `{status:'cancelled'}`. `card` devolve `init_point`.

- [ ] **Step 1:** Teste de `toAccount`/`toRow` não é possível sem Deno; manter as duas em `subscription.ts` e testar ida e volta em `tests/subscription.test.ts` (`toRow({preapprovalId:'A'})` → `{mp_preapproval_id:'A'}`, sem outras chaves). Rodar → FAIL.
- [ ] **Step 2:** Implementar; `npm test` → PASS.
- [ ] **Step 3:** `npx -y deno@2 check supabase/functions/billing-mp-subscribe/index.ts supabase/functions/billing-mp-manage/index.ts supabase/functions/mp-webhook/index.ts` → sem erro.
- [ ] **Step 4:** Commit `feat: criar e gerenciar assinatura no Mercado Pago`.

### Task 4: `billing-mp-webhook`

**Files:** Create `supabase/functions/billing-mp-webhook/index.ts` · Modify `supabase/config.toml` (`[functions.billing-mp-webhook] verify_jwt = false`)

**Interfaces — Consumes:** Tasks 1–3.
- Só POST. Tipo `subscription_preapproval` → `GET /preapproval/{id}`; `subscription_authorized_payment` → `GET /authorized_payments/{id}` (usa `preapproval_id`, `payment.status`, `transaction_amount`, `debit_date`). **Formato não verificado:** logar tipo e chaves do objeto (sem valores pessoais) e responder 200 para tipo desconhecido. Resposta sem os campos esperados → log + 500.
- Assinatura inválida (`MP_SUBS_WEBHOOK_SECRET`) → 401. 404 no MP → 200. Conta achada por `mp_preapproval_id`, senão por `external_reference` (UUID).
- Chave de idempotência `${kind}:${id}:${status}`; reivindica antes, apaga se falhar, responde 500.
- `update`: grava com filtro no `mp_preapproval_id` e `mp_paid_at` lidos; zero linhas → solta a chave e 500. E-mail só depois de gravar, via `send-email` (`welcome`, `payment_failed`, `cancellation`), destinatário por `auth.admin.getUserById`; falha de e-mail não falha o webhook.

- [ ] **Step 1:** Implementar. **Step 2:** `npx -y deno@2 check supabase/functions/billing-mp-webhook/index.ts` → sem erro; `npm test` → PASS.
- [ ] **Step 3:** Commit `feat: webhook da assinatura do Mercado Pago`.

### Task 5: Telas

**Files:** Create `src/lib/billing.ts`, `src/components/dashboard/MpSubscription.tsx`, test `tests/billing.test.ts` · Modify `src/types/saas.ts`, `src/types/database.ts`, `src/contexts/SaasAccountContext.tsx` (+ o repositório da conta, se não selecionar `*`), `src/pages/saas/Pagamento.tsx`, `src/pages/saas/Registrar.tsx`, `src/pages/dashboard/DashboardAssinatura.tsx`, `src/guards/SaasGuard.tsx`

**Interfaces — Produces:** `SaasAccount` ganha `hasStripeSubscription: boolean`, `hasMpSubscription: boolean`, `mpPendingPlan: SaasPlan | null`, `mpPaidAt: string | null`, `mpPayerEmail: string | null`. `billing.ts` (sem `import.meta`): `billingProvider(a, flag: string | undefined): 'stripe' | 'mp'`.

- [ ] **Step 1:** Testes: MP vivo com flag desligada → `mp`; Stripe vivo com flag `mp` → `stripe`; sem assinatura → segue a flag; sem flag → `stripe`. Rodar → FAIL; implementar; PASS.
- [ ] **Step 2:** `MpSubscription.tsx`: campo com o rótulo exato `E-mail da sua conta Mercado Pago` (preenchido com `mpPayerEmail ?? email`), botão de assinar, "Trocar cartão", "Cancelar assinatura" com `AlertDialog` dizendo até quando o acesso vale, aviso de downgrade agendado e de upgrade ("o novo valor vem na próxima cobrança"). Em `past_due` só trocar cartão e cancelar. Troca de plano desabilitada sem `mpPaidAt`.
- [ ] **Step 3:** `Pagamento` e `DashboardAssinatura` usam o componente quando `billingProvider` é `mp`; nesse caso sem pré-criar checkout, sem ping em `Registrar` e sem texto de proporcional ou de Stripe. O ramo Stripe fica como está.
- [ ] **Step 4:** Retorno `?assinatura=retorno`: `SaasGuard` consulta como no `checkout=success` quando sem plano; a tela de espera do MP diz `Estamos processando sua assinatura. Pode levar cerca de 1 hora.` e nunca "pagamento recebido". Na Assinatura, com `mpPendingPlan` sem `mpPaidAt`, mostrar o mesmo aviso; "confirmado" só com `mpPaidAt`.
- [ ] **Step 5:** Antes de escrever o componente, usar os skills `anti-ia-frontend` e `frontend-design` seguindo o visual atual da tela (tema escuro). `npm test && npm run build` → PASS. Conferir no navegador a 375px e desktop com a flag ligada e desligada; modo demo não chama função nenhuma.
- [ ] **Step 6:** Commit `feat: telas da assinatura pelo Mercado Pago`.

### Task 6: Textos legais e roteiro de ativação

**Files:** Modify `src/pages/legal/Termos.tsx`, `src/pages/legal/Privacidade.tsx`

- [ ] **Step 1:** Citar o Mercado Pago ao lado do Stripe (cobrança da assinatura e pagamento online de corte/loja; e-mail do pagador guardado; cartão fica com o provedor). Passar pelo skill `anti-ia-escrita`. Não prometer o que não foi conferido.
- [ ] **Step 2:** `npm test && npm run build` → PASS. Commit `docs: termos e privacidade citam o Mercado Pago`.
- [ ] **Step 3:** Parar e pedir ok. Ativação, cada item com ok: (1) conferir assinaturas Stripe vivas; (2) aplicar a migração (não usar `db push`: há migrações pendentes de outras sessões) e registrar em `schema_migrations`; (3) deploy das 3 funções + `mp-webhook` se `mp.ts` mudou; (4) `MP_SUBS_WEBHOOK_SECRET`; (5) teste de ponta a ponta (ver "A confirmar" no spec; se precisar de token do vendedor de teste, trocar o secret temporariamente e restaurar); (6) só então push e `VITE_SUBS_PROVIDER=mp`.
