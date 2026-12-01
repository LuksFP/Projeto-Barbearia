-- Pix na chave do próprio barbeiro, pra quem não usa o Mercado Pago. O dinheiro
-- vai direto pro banco dele, sem gateway e sem taxa da plataforma. Ninguém avisa
-- o sistema quando cai: o pedido fica "a conferir" até a equipe confirmar.
-- Barbearia com Mercado Pago ligado continua no Mercado Pago.

CREATE TABLE IF NOT EXISTS public.shop_pix_keys (
  barbershop_id uuid PRIMARY KEY REFERENCES public.barbershops(id) ON DELETE CASCADE,
  key_type      text NOT NULL CHECK (key_type IN ('cpf', 'cnpj', 'phone', 'email', 'random')),
  pix_key       text NOT NULL CHECK (
    CASE key_type
      WHEN 'cpf'    THEN pix_key ~ '^[0-9]{11}$'
      WHEN 'cnpj'   THEN pix_key ~ '^[0-9]{14}$'
      WHEN 'phone'  THEN pix_key ~ '^\+55[0-9]{11}$'
      WHEN 'email'  THEN pix_key ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' AND length(pix_key) <= 77
      ELSE pix_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    END),
  holder_name   text NOT NULL CHECK (length(btrim(holder_name)) BETWEEN 2 AND 60),
  city          text NOT NULL CHECK (length(btrim(city)) BETWEEN 2 AND 40),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Trocar a chave muda pra onde vai o dinheiro: só dono/admin
ALTER TABLE public.shop_pix_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shop_pix_keys FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shop_pix_keys TO authenticated;
DROP POLICY IF EXISTS "admin manages own pix key" ON public.shop_pix_keys;
CREATE POLICY "admin manages own pix key" ON public.shop_pix_keys
  FOR ALL TO authenticated
  USING (barbershop_id IN (SELECT public.my_admin_barbershop_ids()))
  WITH CHECK (barbershop_id IN (SELECT public.my_admin_barbershop_ids()));

CREATE TABLE IF NOT EXISTS public.own_pix_charges (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barbershop_id  uuid NOT NULL REFERENCES public.barbershops(id) ON DELETE CASCADE,
  order_id       uuid,
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE CASCADE,
  amount         numeric(10,2) NOT NULL CHECK (amount > 0),
  confirmed_at   timestamptz,              -- NULL = a conferir
  confirmed_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (order_id IS NOT NULL OR appointment_id IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS own_pix_order_uq ON public.own_pix_charges (order_id) WHERE order_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS own_pix_appointment_uq ON public.own_pix_charges (appointment_id) WHERE appointment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS own_pix_shop_idx ON public.own_pix_charges (barbershop_id, created_at DESC);

ALTER TABLE public.own_pix_charges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.own_pix_charges FROM anon, authenticated;
GRANT SELECT ON public.own_pix_charges TO authenticated;
DROP POLICY IF EXISTS "team reads own pix charges" ON public.own_pix_charges;
CREATE POLICY "team reads own pix charges" ON public.own_pix_charges
  FOR SELECT TO authenticated
  USING (barbershop_id IN (SELECT public.my_barbershop_ids()));

CREATE OR REPLACE FUNCTION public.public_shop_pays_own_pix(p_barbershop_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.shop_pix_keys k JOIN public.barbershops b ON b.id = k.barbershop_id
     WHERE k.barbershop_id = p_barbershop_id AND b.active
  ) AND NOT public.public_store_pays_online(p_barbershop_id);
$$;
REVOKE ALL ON FUNCTION public.public_shop_pays_own_pix(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_shop_pays_own_pix(uuid) TO anon, authenticated;

-- A chave só sai pra quem tem horário ou pedido aberto e acerta o telefone.
-- O valor sai do banco, nunca do navegador.
CREATE OR REPLACE FUNCTION public.public_own_pix_charge(
  p_phone text, p_appointment_id uuid DEFAULT NULL, p_order_id uuid DEFAULT NULL
)
RETURNS TABLE (charge_id uuid, key_type text, pix_key text, holder_name text, city text, amount numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_phone  text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_shop   uuid;
  v_total  numeric := 0;
  v_part   numeric;
  v_line_shop uuid;
  v_id     uuid;
BEGIN
  IF p_appointment_id IS NULL AND p_order_id IS NULL THEN
    RAISE EXCEPTION 'Nada pra pagar';
  END IF;
  IF NOT public.hit_rate_limit('ownpix:' || public.request_ip(), 30, 3600) THEN
    RAISE EXCEPTION 'Muitas tentativas. Espere um pouco ou pague no local.';
  END IF;

  IF p_appointment_id IS NOT NULL THEN
    SELECT a.barbershop_id, coalesce(a.price, 0) INTO v_shop, v_total
      FROM public.appointments a
     WHERE a.id = p_appointment_id
       AND regexp_replace(a.client_phone, '\D', '', 'g') = v_phone
       AND a.status IN ('pending', 'confirmed')
       AND ((a.date::text || ' ' || left(a.time::text, 5))::timestamp AT TIME ZONE 'America/Sao_Paulo') > now();
    IF v_shop IS NULL THEN RAISE EXCEPTION 'Horário não encontrado'; END IF;
  END IF;

  IF p_order_id IS NOT NULL THEN
    SELECT s.barbershop_id, sum(s.unit_price * s.quantity) INTO v_line_shop, v_part
      FROM public.product_sales s
     WHERE s.order_id = p_order_id
       AND regexp_replace(s.client_phone, '\D', '', 'g') = v_phone
       AND s.status = 'reservado'
       AND (s.appointment_id IS NULL OR p_appointment_id IS NULL OR s.appointment_id = p_appointment_id)
       AND (s.appointment_id IS NOT NULL OR s.created_at > now() - interval '2 hours')
     GROUP BY s.barbershop_id;
    IF v_line_shop IS NULL OR (v_shop IS NOT NULL AND v_line_shop <> v_shop) THEN
      RAISE EXCEPTION 'Pedido não encontrado';
    END IF;
    v_shop := v_line_shop;
    v_total := v_total + v_part;
  END IF;

  IF v_total <= 0 THEN RAISE EXCEPTION 'Nada pra pagar'; END IF;
  IF NOT public.public_shop_pays_own_pix(v_shop) THEN
    RAISE EXCEPTION 'Essa barbearia não recebe Pix pelo site';
  END IF;
  IF EXISTS (SELECT 1 FROM public.online_payments o
              WHERE o.status = 'pago' AND (o.appointment_id = p_appointment_id OR o.order_id = p_order_id))
     OR EXISTS (SELECT 1 FROM public.own_pix_charges c
                 WHERE c.confirmed_at IS NOT NULL AND (c.appointment_id = p_appointment_id OR c.order_id = p_order_id)) THEN
    RAISE EXCEPTION 'Já está pago';
  END IF;

  -- Pedir de novo reaproveita a cobrança
  DELETE FROM public.own_pix_charges c
   WHERE c.confirmed_at IS NULL AND (c.appointment_id = p_appointment_id OR c.order_id = p_order_id);
  INSERT INTO public.own_pix_charges (barbershop_id, order_id, appointment_id, amount)
  VALUES (v_shop, p_order_id, p_appointment_id, round(v_total, 2))
  RETURNING id INTO v_id;

  RETURN QUERY
    SELECT v_id, k.key_type, k.pix_key, k.holder_name, k.city, round(v_total, 2)
      FROM public.shop_pix_keys k WHERE k.barbershop_id = v_shop;
END;
$$;
REVOKE ALL ON FUNCTION public.public_own_pix_charge(text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_own_pix_charge(text, uuid, uuid) TO anon, authenticated;

-- "O Pix caiu" (e desfazer): qualquer pessoa da equipe, como quem recebe no balcão
CREATE OR REPLACE FUNCTION public.set_own_pix_confirmed(p_charge_id uuid, p_confirmed boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  UPDATE public.own_pix_charges
     SET confirmed_at = CASE WHEN p_confirmed THEN now() END,
         confirmed_by = CASE WHEN p_confirmed THEN auth.uid() END
   WHERE id = p_charge_id AND barbershop_id IN (SELECT public.my_barbershop_ids());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sem permissão' USING ERRCODE = 'insufficient_privilege';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_own_pix_confirmed(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_own_pix_confirmed(uuid, boolean) TO authenticated;
