// Chave do pagamento online (Mercado Pago). Ligada desde 2026-12-01.
// Desligar: VITE_ONLINE_PAYMENT=off na Vercel (e redeploy do front): some a
// seção em Configurações, o anúncio e a escolha de pagamento no site. Com ela
// ligada, o site só oferece Pix e cartão se a barbearia conectou a conta.
export const ONLINE_PAYMENT_ON = import.meta.env.VITE_ONLINE_PAYMENT !== 'off'
