-- Taxa do Mercado Pago separada da comissão da plataforma (platform_fee), pra
-- barbearia ver quanto cada um descontou. NULL = o MP ainda não informou.
ALTER TABLE public.online_payments
  ADD COLUMN IF NOT EXISTS mp_fee numeric(10,2) CHECK (mp_fee >= 0);
