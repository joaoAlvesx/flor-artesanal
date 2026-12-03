import { BRAZILIAN_UFS, isValidPhone, isValidTaxId } from "@/lib/validation";
import { CEP_FIELDS, cepDigits, formatCep, lookupCep, mergeCepAddress, type CepAddress, type CepField } from "@/lib/cep";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { AlertCircle, Check, LoaderCircle, MapPin, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import AccountPrivacy from "@/components/AccountPrivacy";
import CustomerAccountNavigation from "@/components/CustomerAccountNavigation";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import {
  deleteCustomerAddress,
  loadCustomerAddresses,
  loadCustomerProfile,
  saveCustomerAddress,
  updateCustomerProfile,
  type CustomerAddress,
  type CustomerAddressForm,
} from "@/lib/customer";

const EMPTY_ADDRESS: CustomerAddressForm = {
  label: "Casa",
  recipient_name: "",
  recipient_phone: "",
  postal_code: "",
  street: "",
  number: "",
  complement: "",
  neighborhood: "",
  city: "",
  state: "MS",
  is_default: false,
};

export default function CustomerAccount() {
  useDocumentTitle("Minha conta");
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [taxId, setTaxId] = useState("");
  const [email, setEmail] = useState("");
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [addressForm, setAddressForm] = useState<CustomerAddressForm | null>(null);
  const [addressToRemove, setAddressToRemove] = useState<CustomerAddress | null>(null);
  // Falha no carregamento não pode liberar formulários vazios: o cliente redigitaria dados já salvos
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { hash } = useLocation();

  const refresh = async () => {
    const [profile, nextAddresses] = await Promise.all([
      loadCustomerProfile(),
      loadCustomerAddresses(),
    ]);
    setFullName(profile.full_name ?? "");
    setPhone(profile.phone ?? "");
    setTaxId(profile.tax_id ?? "");
    setEmail(profile.email ?? "");
    setAddresses(nextAddresses);
  };

  // Ações em endereços recarregam só a lista, para não sobrescrever edições não salvas em "Dados pessoais"
  const addressRequest = useRef(0);
  const refreshAddresses = async () => {
    const request = ++addressRequest.current;
    const next = await loadCustomerAddresses();
    if (request === addressRequest.current) setAddresses(next);
  };
  // Busca pelo CEP: só a última digitação vale (o cliente pode corrigir o CEP antes da resposta chegar)
  const [cepStatus, setCepStatus] = useState<"idle" | "loading" | "found" | "not_found" | "error">("idle");
  const cepRequest = useRef(0);
  // Campos editados à mão desde a última troca de CEP (a busca não os sobrescreve)
  const manualFields = useRef(new Set<CepField>());
  // O que a última busca preencheu (para não misturar rua/bairro de dois CEPs)
  const autoValues = useRef<Partial<CepAddress>>({});
  const formRef = useRef(addressForm);
  useLayoutEffect(() => { formRef.current = addressForm; }, [addressForm]);
  const cepInput = useRef<HTMLInputElement>(null);
  const streetInput = useRef<HTMLInputElement>(null);
  const neighborhoodInput = useRef<HTMLInputElement>(null);
  const numberInput = useRef<HTMLInputElement>(null);

  const setAddressField = (field: keyof CustomerAddressForm, value: string) => {
    if ((CEP_FIELDS as string[]).includes(field)) manualFields.current.add(field as CepField);
    setAddressForm((form) => (form ? { ...form, [field]: value } : form));
  };

  const handleCepChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const postal_code = formatCep(event.target.value);
    setAddressForm((form) => (form ? { ...form, postal_code } : form));
    const request = ++cepRequest.current;
    manualFields.current = new Set();
    if (cepDigits(postal_code).length !== 8) {
      setCepStatus("idle");
      return;
    }
    setCepStatus("loading");
    try {
      const found = await lookupCep(postal_code);
      const form = formRef.current;
      if (request !== cepRequest.current || !form) return;
      if (!found) {
        setCepStatus("not_found");
        return;
      }
      const current = { street: form.street, neighborhood: form.neighborhood, city: form.city, state: form.state };
      const merged = mergeCepAddress(current, found, manualFields.current, autoValues.current);
      autoValues.current = Object.fromEntries(CEP_FIELDS.filter((f) => !manualFields.current.has(f)).map((f) => [f, found[f]]));
      setAddressForm((latest) => (latest ? { ...latest, ...merged } : latest));
      setCepStatus("found");
      // Só move o foco se o cliente ainda estiver no CEP: vai para o primeiro campo que falta
      if (document.activeElement === cepInput.current) {
        (!merged.street ? streetInput : !merged.neighborhood ? neighborhoodInput : numberInput).current?.focus();
      }
    } catch {
      if (request === cepRequest.current) setCepStatus("error");
    }
  };

  // Uma ação de endereço por vez (remover/tornar principal), para não intercalar gravações
  const [addressBusy, setAddressBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    void refresh()
      .catch(() => { if (active) setLoadFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  // Link "Minha conta → Privacidade e dados" (Política de Privacidade) rola até a seção depois de carregar
  useEffect(() => {
    if (!loading && hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [loading, hash]);

  const handleProfileSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSavingProfile(true);
    try {
      await updateCustomerProfile({ fullName, phone, taxId });
      toast({ title: "Dados pessoais atualizados" });
    } catch (error) {
      toast({ title: "Não foi possível salvar", description: error instanceof Error ? error.message : undefined, variant: "destructive" });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddressSubmit = async (event: FormEvent) => {
    event.preventDefault();
    // Salvar no meio da busca gravaria o CEP novo com a rua/cidade antigas
    if (!addressForm || cepStatus === "loading") return;
    const postalCode = addressForm.postal_code.replace(/\D/g, "");
    const state = addressForm.state.trim().toUpperCase();
    if (postalCode.length !== 8 || state.length !== 2) {
      toast({ title: "Confira o CEP e a UF", description: "O CEP deve ter 8 números e a UF, 2 letras.", variant: "destructive" });
      return;
    }
    setSavingAddress(true);
    try {
      await saveCustomerAddress({ ...addressForm, postal_code: postalCode, state });
      await refreshAddresses();
      setAddressForm(null);
      toast({ title: "Endereço salvo" });
    } catch (error) {
      toast({ title: "Não foi possível salvar o endereço", description: error instanceof Error ? error.message : undefined, variant: "destructive" });
    } finally {
      setSavingAddress(false);
    }
  };

  // Abrir/fechar o formulário zera a busca de CEP pendente
  const openAddressForm = (form: CustomerAddressForm | null) => {
    cepRequest.current++;
    manualFields.current = new Set();
    autoValues.current = {};
    setCepStatus("idle");
    setAddressForm(form);
  };

  const editAddress = (address: CustomerAddress) => openAddressForm({
    id: address.id,
    label: address.label,
    recipient_name: address.recipient_name,
    recipient_phone: address.recipient_phone ?? "",
    postal_code: formatCep(address.postal_code),
    street: address.street,
    number: address.number,
    complement: address.complement ?? "",
    neighborhood: address.neighborhood,
    city: address.city,
    state: address.state,
    is_default: address.is_default,
  });

  const removeAddress = async (address: CustomerAddress) => {
    if (addressBusy) return;
    setAddressBusy(true);
    try {
      await deleteCustomerAddress(address);
      await refreshAddresses();
      toast({ title: "Endereço removido" });
    } catch (error) {
      toast({ title: "Não foi possível remover", description: error instanceof Error ? error.message : undefined, variant: "destructive" });
    } finally {
      setAddressBusy(false);
    }
  };

  const makeDefault = async (address: CustomerAddress) => {
    if (addressBusy) return;
    setAddressBusy(true);
    try {
      await saveCustomerAddress({
        id: address.id,
        label: address.label,
        recipient_name: address.recipient_name,
        recipient_phone: address.recipient_phone,
        postal_code: formatCep(address.postal_code),
        street: address.street,
        number: address.number,
        complement: address.complement,
        neighborhood: address.neighborhood,
        city: address.city,
        state: address.state,
        is_default: true,
      });
      await refreshAddresses();
      toast({ title: "Endereço principal atualizado" });
    } catch (error) {
      toast({ title: "Não foi possível alterar", description: error instanceof Error ? error.message : undefined, variant: "destructive" });
    } finally {
      setAddressBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-6xl px-4 py-6 md:py-10">
        <CustomerAccountNavigation active="account" />
        {loading ? (
          <div role="status" aria-label="Carregando sua conta" className="flex justify-center py-24"><LoaderCircle className="h-8 w-8 animate-spin text-primary-text" /></div>
        ) : loadFailed ? (
          <Alert variant="destructive" className="max-w-2xl">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Não foi possível carregar sua conta</AlertTitle>
            <AlertDescription className="space-y-3">
              <p>Não conseguimos consultar seus dados agora. Verifique sua conexão e tente de novo.</p>
              <Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>Tentar novamente</Button>
            </AlertDescription>
          </Alert>
        ) : (
          <div className="grid gap-4 md:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
            <Card>
              <CardHeader>
                <CardTitle className="font-artisan">Dados pessoais</CardTitle>
                <CardDescription>Usaremos estes dados durante o checkout e no acompanhamento dos pedidos.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleProfileSubmit} className="space-y-4">
                  <div className="space-y-2"><Label htmlFor="account-name">Nome completo</Label><Input id="account-name" autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} required /></div>
                  <div className="space-y-2"><Label htmlFor="account-email">E-mail</Label><Input id="account-email" type="email" value={email} disabled /><p className="text-xs text-muted-foreground">O e-mail é controlado pela autenticação da conta.</p></div>
                  <div className="space-y-2"><Label htmlFor="account-phone">Telefone</Label><Input aria-describedby="account-phone-error" id="account-phone" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /><span id="account-phone-error" className="text-sm text-destructive">{phone && !isValidPhone(phone) ? "Informe um telefone com DDD." : ""}</span></div>
                  <div className="space-y-2"><Label htmlFor="account-tax-id">CPF ou CNPJ</Label><Input aria-describedby="account-tax-id-error" id="account-tax-id" inputMode="numeric" value={taxId} onChange={(event) => setTaxId(event.target.value)} /><span id="account-tax-id-error" className="text-sm text-destructive">{taxId && !isValidTaxId(taxId) ? "Informe um CPF ou CNPJ válido." : ""}</span></div>
                  <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={savingProfile}>{savingProfile ? <LoaderCircle className="animate-spin" /> : <Check />} Salvar dados</Button>
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
                <div className="space-y-1.5">
                  <CardTitle className="font-artisan">Endereços</CardTitle>
                  <CardDescription>Cadastre os locais que poderão receber seus pedidos.</CardDescription>
                </div>
                {!addressForm && <Button size="sm" onClick={() => openAddressForm({ ...EMPTY_ADDRESS, recipient_name: fullName, recipient_phone: phone, is_default: addresses.length === 0 })}><Plus /> Adicionar</Button>}
              </CardHeader>
              <CardContent className="space-y-4">
                {addressForm && (
                  <form onSubmit={handleAddressSubmit} className="space-y-4 rounded-lg border bg-muted/40 p-4">
                    <div className="flex items-center justify-between"><h3 className="font-medium">{addressForm.id ? "Editar endereço" : "Novo endereço"}</h3><Button type="button" size="icon" variant="ghost" onClick={() => openAddressForm(null)} aria-label="Cancelar"><X /></Button></div>
                    <div className="space-y-2 sm:max-w-[16rem]">
                      <Label htmlFor="address-postal_code">CEP *</Label>
                      <div className="relative">
                        <Input id="address-postal_code" ref={cepInput} inputMode="numeric" autoComplete="postal-code" maxLength={9} placeholder="00000-000" aria-describedby="address-postal_code-status" value={addressForm.postal_code} onChange={handleCepChange} required />
                        {cepStatus === "loading" && <LoaderCircle className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
                      </div>
                      <p id="address-postal_code-status" role="status" className="text-xs text-muted-foreground">
                        {cepStatus === "loading" ? "Buscando endereço…"
                          : cepStatus === "found" && (!addressForm.street || !addressForm.neighborhood) ? "Cidade preenchida pelo CEP. Informe rua, bairro e número."
                          : cepStatus === "found" ? "Endereço preenchido pelo CEP. Confira e informe o número."
                          : cepStatus === "not_found" ? "CEP não encontrado. Confira os números ou preencha o endereço."
                          : cepStatus === "error" ? "Não foi possível buscar o CEP agora. Preencha o endereço."
                          : "Digite o CEP para preencher o endereço."}
                      </p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-2"><Label htmlFor="address-label">Identificação *</Label><Input id="address-label" value={addressForm.label} onChange={(event) => setAddressForm({ ...addressForm, label: event.target.value })} placeholder="Casa, Trabalho…" required /></div>
                      <div className="space-y-2"><Label htmlFor="address-recipient_name">Destinatário *</Label><Input id="address-recipient_name" autoComplete="name" value={addressForm.recipient_name} onChange={(event) => setAddressForm({ ...addressForm, recipient_name: event.target.value })} required /></div>
                      <div className="space-y-2"><Label htmlFor="address-recipient_phone">Telefone</Label><Input aria-describedby="address-recipient_phone-error" id="address-recipient_phone" required inputMode="tel" autoComplete="tel" value={addressForm.recipient_phone ?? ""} onChange={(event) => setAddressForm({ ...addressForm, recipient_phone: event.target.value })} /><span id="address-recipient_phone-error" className="text-sm text-destructive">{addressForm.recipient_phone && !isValidPhone(addressForm.recipient_phone) ? "Informe um telefone com DDD." : ""}</span></div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
                      <div className="space-y-2"><Label htmlFor="address-street">Logradouro *</Label><Input id="address-street" ref={streetInput} autoComplete="address-line1" value={addressForm.street} onChange={(event) => setAddressField("street", event.target.value)} required /></div>
                      <div className="space-y-2"><Label htmlFor="address-number">Número *</Label><Input id="address-number" ref={numberInput} value={addressForm.number} onChange={(event) => setAddressForm({ ...addressForm, number: event.target.value })} required /></div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-2"><Label htmlFor="address-complement">Complemento</Label><Input id="address-complement" autoComplete="address-line2" value={addressForm.complement ?? ""} onChange={(event) => setAddressForm({ ...addressForm, complement: event.target.value })} /></div>
                      <div className="space-y-2"><Label htmlFor="address-neighborhood">Bairro *</Label><Input id="address-neighborhood" ref={neighborhoodInput} value={addressForm.neighborhood} onChange={(event) => setAddressField("neighborhood", event.target.value)} required /></div>
                      <div className="space-y-2"><Label htmlFor="address-city">Cidade *</Label><Input id="address-city" autoComplete="address-level2" value={addressForm.city} onChange={(event) => setAddressField("city", event.target.value)} required /></div>
                      <div className="space-y-2"><Label htmlFor="address-state">UF *</Label><select id="address-state" className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-base md:h-10 md:text-sm" value={addressForm.state} onChange={(event) => setAddressField("state", event.target.value)} required>{BRAZILIAN_UFS.map(uf => <option key={uf}>{uf}</option>)}</select></div>
                    </div>
                    <div className="flex items-center gap-2"><Checkbox id="address-default" className="h-5 w-5" checked={addressForm.is_default} onCheckedChange={(checked) => setAddressForm({ ...addressForm, is_default: checked === true })} /><Label htmlFor="address-default" className="font-normal">Usar como endereço principal</Label></div>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row"><Button type="button" variant="outline" size="lg" onClick={() => openAddressForm(null)}>Cancelar</Button><Button type="submit" size="lg" disabled={savingAddress || addressBusy || cepStatus === "loading"}>{savingAddress && <LoaderCircle className="animate-spin" />} Salvar endereço</Button></div>
                  </form>
                )}

                {addresses.length === 0 && !addressForm ? (
                  <div className="rounded-lg border border-dashed px-6 py-10 text-center text-muted-foreground"><MapPin className="mx-auto mb-3 h-8 w-8" /><p>Nenhum endereço cadastrado.</p></div>
                ) : (
                  addresses.map((address) => (
                    <div key={address.id} className="flex gap-3 rounded-lg border p-4">
                      <MapPin className="mt-1 h-5 w-5 shrink-0 text-primary-text" />
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-2"><h3 className="font-medium">{address.label}</h3>{address.is_default && <Badge><Star className="mr-1 h-3 w-3" />Principal</Badge>}</div>
                        <p className="text-sm text-muted-foreground">{address.recipient_name}</p>
                        <p className="text-sm text-muted-foreground">{address.street}, {address.number}{address.complement ? ` — ${address.complement}` : ""}</p>
                        <p className="text-sm text-muted-foreground">{address.neighborhood}, {address.city}/{address.state} — CEP {address.postal_code}</p>
                      </div>
                      <div className="flex shrink-0 flex-col gap-1">
                        {!address.is_default && <Button size="icon" variant="ghost" disabled={addressBusy || savingAddress} onClick={() => makeDefault(address)} title="Tornar principal" aria-label={`Tornar ${address.label} o endereço principal`}><Star /></Button>}
                        <Button size="icon" variant="ghost" disabled={addressBusy || savingAddress} onClick={() => editAddress(address)} title="Editar" aria-label={`Editar ${address.label}`}><Pencil /></Button>
                        <Button size="icon" variant="ghost" className="text-destructive" disabled={addressBusy || savingAddress} onClick={() => setAddressToRemove(address)} title="Remover" aria-label={`Remover ${address.label}`}><Trash2 /></Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
            <AccountPrivacy />
          </div>
        )}
      </main>
      <AlertDialog open={addressToRemove !== null} onOpenChange={(open) => !open && setAddressToRemove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover o endereço “{addressToRemove?.label}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {addressToRemove && `${addressToRemove.street}, ${addressToRemove.number} — ${addressToRemove.city}/${addressToRemove.state}`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { if (addressToRemove) void removeAddress(addressToRemove); }}
            >
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Footer />
    </div>
  );
}
