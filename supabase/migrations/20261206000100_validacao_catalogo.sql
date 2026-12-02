create function public.is_valid_tax_id(value text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  digits text := translate(value, ' ./-', '');
  n integer := length(digits);
  total integer;
  weight integer;
  remainder integer;
begin
  if value is null or n not in (11,14) or digits !~ '^[0-9]+$' or digits ~ '^([0-9])\1+$' then return false; end if;
  for pos in n-2..n-1 loop
    total := 0;
    for i in 0..pos-1 loop
      weight := case when n = 11 then pos+1-i else (pos-1-i)%8+2 end;
      total := total + substr(digits,i+1,1)::integer * weight;
    end loop;
    remainder := total % 11;
    if substr(digits,pos+1,1)::integer <> (case when remainder < 2 then 0 else 11-remainder end) then return false; end if;
  end loop;
  return true;
end;
$$;

alter table public.customer_profiles add constraint customer_profiles_valid_tax_id
  check (tax_id is null or public.is_valid_tax_id(tax_id)) not valid;
