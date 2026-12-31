/* Prueba negativa del chequeo de orden: referencia clientes antes de crearlo */
begin;
create table private.frases_panel (
  cliente_id uuid primary key references public.clientes (id)
);
create table public.clientes (id uuid primary key);
commit;
