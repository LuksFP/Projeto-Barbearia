# Mensalidade do BarberPro pelo Mercado Pago

## Intenção
O dono da barbearia passa a assinar Básico (R$ 19,90), Pro (R$ 59,90) ou Premium (R$ 79,90)
pelo Mercado Pago, no lugar do Stripe.

## Fora do escopo
Clube VIP; pagamento de corte e produto (já codado, em teste); remover o código do Stripe;
migração para o Railway; mudar preços, planos ou o teste grátis.

Não pode acontecer: plano liberado sem confirmação do MP numa assinatura nova; duas
assinaturas cobrando a mesma conta; dono perder período já pago.

## Caminhos considerados
- **A. Transição (escolhido):** novas assinaturas no MP; Stripe fica no código, sem uso, até o
  primeiro pagamento real dar certo. Contra: código duplicado por um tempo.
- B. Troca direta: menos código, sem volta rápida.
- C. Os dois à escolha do dono: dois sistemas para manter.

## Decidido com o usuário
- Caminho A.
- Subir de plano libera na hora; o valor novo entra na próxima cobrança, sem proporcional.
  Risco aceito: dá para subir, usar e cancelar sem pagar a diferença.
- Clube VIP depois.

## Como funciona
Aplicação MP `BarberProNexioAssinaturas`. Assinatura sem plano associado (`/preapproval`,
sem `preapproval_plan`). Preço definido no servidor, nunca vindo do navegador.

**Chave de troca:** `VITE_SUBS_PROVIDER=mp` na Vercel. Sem ela, o front segue no Stripe.
Voltar atrás = tirar a variável e publicar de novo. Conta com assinatura Stripe viva continua
nas telas do Stripe. Antes de ligar, conferir se existe alguma.

**Banco** (migração nova em `saas_accounts`): `mp_preapproval_id` (único), `mp_payer_email`,
`mp_pending_plan`. As três entram na trava `prevent_billing_field_update`. O cron
`revoke-cancelled-plans` também limpa o id do MP. `nexora_assinaturas()` passa a contar o MP
como `pago` somente quando houver cobrança aprovada. Para isso: `mp_paid_at` (também travada).
Tabela de idempotência para os avisos, acessível só ao service role.

**Funções:**
- `billing-mp-subscribe` (logado): recebe `plan` e `payerEmail`. Recusa se já há assinatura
  viva. Cancela tentativa pendente anterior, cria o `/preapproval` com status `pending`,
  `external_reference` = id da conta, 1 mês, BRL, e devolve o `init_point`.
- `billing-mp-manage` (logado): `change` (troca valor via PUT) e `cancel`.
- `billing-mp-webhook` (sem JWT): confere a assinatura se `MP_SUBS_WEBHOOK_SECRET` existir
  (inválida = 401) e sempre busca o objeto na API. Só age se o id for o da conta e o valor
  bater. Erro nosso = 500, para o MP reenviar. Aviso repetido ou fora de ordem não pode
  duplicar e-mail nem reativar conta cancelada. Se uma tentativa antiga for autorizada, ela é
  cancelada no MP.

**Estados:**
| Acontecimento | Efeito na conta |
|---|---|
| Assinatura criada, sem pagamento | nada muda (teste grátis continua) |
| 1ª cobrança aprovada | `active`, plano liberado, e-mail de boas-vindas |
| Cartão autorizado, cobrança ainda não aprovada | nada muda; tela mostra "processando" |
| Cobrança recusada em conta ativa | `past_due`, carência de 3 dias que já existe, e-mail |
| Cobrança aprovada depois | volta a `active` |
| Dono cancela | cancela no MP; `cancelling` até a data da próxima cobrança |
| MP cancela por falta de pagamento | `cancelled` |

**Telas** (`Pagamento`, `DashboardAssinatura`): campo "E-mail da sua conta Mercado Pago"
(preenchido com o do login; o MP recusa se for diferente do pagador); sem pré-criar checkout
ao abrir a página; retorno mostra "processando, pode levar cerca de 1 hora" e só diz
"confirmado" quando o banco disser; no lugar do portal: "Trocar cartão" (link do MP) e
"Cancelar assinatura" com confirmação; sai o texto de cobrança proporcional.

**Antes de abrir ao público:** Termos e Privacidade citam o Mercado Pago.

## Decisões minhas (revisar)
1. **Descer de plano:** o acesso só diminui quando a próxima cobrança (já no valor menor) for
   aprovada, porque o mês atual foi pago no valor maior.
2. **Subir de plano** só com a conta `active` e ao menos uma cobrança aprovada. Sem isso,
   daria para assinar o Básico sem pagar e subir de graça.
3. **Reassinar durante `cancelling`:** a nova assinatura começa a cobrar na data de fim do
   acesso (`start_date`), para não cobrar duas vezes o mesmo período.
4. **Em `past_due`:** só trocar cartão ou cancelar.
5. Quem assina durante o teste grátis é cobrado na hora.

## A confirmar no teste (não verificado)
- Nomes e formato dos avisos de assinatura e de cobrança (`subscription_preapproval`,
  `subscription_authorized_payment`) e se a caixa "Planos e assinaturas" envia os dois.
- Se `start_date` e a troca de valor funcionam sem plano associado.
- Como testar: um comprador de teste provavelmente não consegue pagar a conta real; pode ser
  preciso um Access Token de uma aplicação criada dentro do vendedor de teste. Se for, o teste
  usa um secret temporário e o de produção volta depois.

## Verificação
Regras de estado em funções puras com testes (incluindo repetição, ordem trocada e valor
errado); migração ensaiada em Postgres descartável; teste de ponta a ponta no MP antes de
ligar a chave. Teste em produção só na conta demo, nunca na Elegance.

## Fica com quem for programar
Nomes internos, organização do código compartilhado, textos de tela.
