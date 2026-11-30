-- Cadastro de produtos livre em todos os planos. O plano limita só o
-- "Leve junto no dia", e isso já é feito na leitura e no pedido pelo
-- LIMIT de barbershop_bump_products (Básico 1, Pro 3, Premium sem limite).
DROP TRIGGER IF EXISTS products_plan_limit ON public.products;
DROP FUNCTION IF EXISTS public.enforce_store_plan_limit();
