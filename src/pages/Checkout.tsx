import { isValidPhone, isValidTaxId } from "@/lib/validation";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { CardPayment, initMercadoPago } from "@mercadopago/sdk-react";
import { QRCodeSVG } from "qrcode.react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Copy,
  LoaderCircle,
  MapPin,
  PackageCheck,
  RefreshCw,
  Truck,
} from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import TermsAcceptanceDialog from "@/components/TermsAcceptanceDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { challengeUrl, paymentPageUrl } from "@/lib/paymentUrl";
import { useCart } from "@/context/useCart";
import { useToast } from "@/hooks/use-toast";
import {
  CheckoutApiError,
  createCardPayment,
  createCheckoutSession,
  createPixPayment,
  refreshPayment,
  requestShippingQuote,
  type CheckoutSession,
  type PaymentResult,
  type ShippingQuote,
  type ShippingSelection,
} from "@/lib/checkout";
import {
  formatCents,
  loadCustomerAddresses,
  loadCustomerOrder,
  loadCustomerProfile,
  type CustomerOrderItem,
  type CustomerAddress,
  type CustomerProfile,
} from "@/lib/customer";

type CardFormData = {
  token: string;
  payment_method_id: string;
  installments: number;
};

type CardAdditionalData = { paymentTypeId?: string };

type StoredCheckout = { session: CheckoutSession; payment: PaymentResult | null };

function storedCheckout(customerId: string): StoredCheckout | null {
  try {
    const raw = sessionStorage.getItem(`gostodumatu:checkout:${customerId}`);
    if (!raw) return null;
    const value = JSON.parse(raw) as StoredCheckout;
    if (!value?.session?.order?.id) return null;
    if (value.payment?.payment) {
      value.payment.payment.ticketUrl = paymentPageUrl(value.payment.payment.ticketUrl);
      value.payment.payment.challengeUrl = challengeUrl(value.payment.payment.challengeUrl);
    }
    return value;
  } catch {
    return null;
  }
}

function apiMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Tente novamente em alguns instantes.";
}

function profileIsComplete(profile: CustomerProfile | null): boolean {
  if (!profile) return false;
  return Boolean(profile.full_name?.trim()) && isValidPhone(profile.phone ?? "") && isValidTaxId(profile.tax_id ?? "");
}

function addressText(address: CustomerAddress): string {
  return `${address.street}, ${address.number}${address.complement ? ` — ${address.complement}` : ""}, ${address.neighborhood}, ${address.city}/${address.state} — CEP ${address.postal_code}`;
}

function paymentMessage(result: PaymentResult): { title: string; description: string; variant: "default" | "destructive" } {
  if (result.orderStatus === "paid") {
    return { title: "Pagamento confirmado", description: "Seu pedido foi recebido e o envio será preparado.", variant: "default" };
  }
  if (result.orderStatus === "refunded") {
    return { title: "Pagamento estornado", description: "O estoque mudou e o valor foi devolvido automaticamente.", variant: "destructive" };
  }
  if (result.orderStatus === "cancelled") {
    return { title: "Pagamento cancelado", description: "Este pedido foi cancelado. Refaça o checkout para comprar novamente.", variant: "destructive" };
  }
  if (result.orderStatus === "expired") {
    return { title: "A reserva expirou", description: "Os produtos voltaram ao estoque. Refaça o checkout para comprar novamente.", variant: "destructive" };
  }
  if (result.orderStatus === "payment_failed") {
    return { title: "Pagamento não aprovado", description: "Confira os dados ou tente outra forma de pagamento.", variant: "destructive" };
  }
  return { title: "Pagamento criado", description: "Aguardando a confirmação do Mercado Pago.", variant: "default" };
}

const CARD_CUSTOMIZATION: ComponentProps<typeof CardPayment>["customization"] = {
  paymentMethods: { minInstallments: 1, maxInstallments: 12, types: { included: ["credit_card", "debit_card", "prepaid_card"] } },
};
// shortcut: tempo fixo para considerar que o formulário não carregou; ajustar se clientes em rede lenta reclamarem
const CARD_READY_TIMEOUT_MS = 20000;

type CardInitialization = { amount: number; payer: { email?: string; identification: { type: string; number: string } } };

// O CardPayment do Mercado Pago recria o formulário (apagando o que foi digitado) sempre que initialization,
// customization ou os callbacks mudam de referência; por isso tudo aqui é estável entre renderizações.
// Falha ao iniciar (bloqueador, rede, SDK fora do ar) não chama onError: o SDK só rejeita a promessa.
// Então, sem onReady no prazo, avisamos sem desmontar (carga lenta ainda pode terminar). A saída é recarregar
// a página: o SDK guarda o download que falhou, só um reload baixa de novo; o checkout volta da sessionStorage.
function CardForm({ initialization, onSubmit }: {
  initialization: CardInitialization;
  onSubmit: (formData: CardFormData, additionalData?: CardAdditionalData) => Promise<void>;
}) {
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState(false);
  const submitRef = useRef(onSubmit);
  useLayoutEffect(() => { submitRef.current = onSubmit; });
  const handleSubmit = useCallback((formData: CardFormData, additionalData?: CardAdditionalData) => submitRef.current(formData, additionalData), []);
  const handleReady = useCallback(() => { setReady(true); setProblem(false); }, []);
  // Erro não crítico (ex.: dado do cartão inválido) o próprio formulário mostra no campo
  const handleError = useCallback((error: { type: string }) => { if (error.type === "critical") setProblem(true); }, []);

  useEffect(() => {
    if (ready) return;
    const timer = window.setTimeout(() => setProblem(true), CARD_READY_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [ready]);

  return (
    <>
      {problem ? (
        <Alert variant="destructive" className="mb-4"><AlertTitle>O formulário do cartão não carregou</AlertTitle><AlertDescription className="space-y-3">
          <p>Verifique a conexão ou desative bloqueadores de anúncio para este site e recarregue. Seu pedido continua reservado. Se preferir, pague com Pix.</p>
          <Button variant="outline" onClick={() => window.location.reload()}><RefreshCw />Recarregar página</Button>
        </AlertDescription></Alert>
      ) : !ready && <p role="status" className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><LoaderCircle className="h-4 w-4 animate-spin" />Carregando formulário do cartão…</p>}
      <CardPayment initialization={initialization} customization={CARD_CUSTOMIZATION} locale="pt-BR" onReady={handleReady} onSubmit={handleSubmit} onError={handleError} />
    </>
  );
}

export default function Checkout() {
  useDocumentTitle("Finalizar pedido");
  const { items, clear, refreshCart, catalogState } = useCart();
  const { toast } = useToast();
  const checkoutKey = useRef(crypto.randomUUID());
  const pixKey = useRef(crypto.randomUUID());
  const cardInFlight = useRef(false);
  // O aceite dos termos é assíncrono: só retoma a reserva se a pessoa ainda estiver no checkout
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [termsDialogOpen, setTermsDialogOpen] = useState(false);
  const clearedOrder = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Falha ao carregar não pode virar "complete seus dados" / "cadastre um endereço"
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState<"quote" | "checkout" | "pix" | "card" | "status" | null>(null);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [addressId, setAddressId] = useState("");
  const [quote, setQuote] = useState<ShippingQuote | null>(null);
  const [selections, setSelections] = useState<Record<string, number>>({});
  const [session, setSession] = useState<CheckoutSession | null>(null);
  const cardAmount = session ? session.order.totalCents / 100 : 0;
  const payerEmail = profile?.email ?? undefined;
  const payerDocument = (profile?.tax_id ?? "").replace(/\D/g, "");
  const cardInitialization = useMemo<CardInitialization>(() => ({
    amount: cardAmount,
    payer: { email: payerEmail, identification: { type: payerDocument.length === 14 ? "CNPJ" : "CPF", number: payerDocument } },
  }), [cardAmount, payerEmail, payerDocument]);
  const [payment, setPayment] = useState<PaymentResult | null>(null);
  // Itens do pedido reservado (o carrinho pode mudar depois da reserva)
  const [orderItems, setOrderItems] = useState<CustomerOrderItem[] | null>(null);
  const paymentAttemptId = payment?.paymentAttemptId;
  const paymentOrderStatus = payment?.orderStatus;

  useEffect(() => { void refreshCart(); }, [refreshCart]);

  const selectedAddress = addresses.find((address) => address.id === addressId) ?? null;
  const selectedShippingCents = useMemo(() => quote?.groups.reduce((total, group) => {
    const serviceId = selections[group.producerId];
    return total + (group.options.find((option) => option.serviceId === serviceId)?.priceCents ?? 0);
  }, 0) ?? 0, [quote, selections]);
  const hasAllShippingSelections = Boolean(quote?.groups.length)
    && quote!.groups.every((group) => Number.isInteger(selections[group.producerId]));

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    Promise.all([loadCustomerProfile(), loadCustomerAddresses()])
      .then(([nextProfile, nextAddresses]) => {
        if (!active) return;
        setProfile(nextProfile);
        setAddresses(nextAddresses);
        setAddressId(nextAddresses.find((address) => address.is_default)?.id ?? nextAddresses[0]?.id ?? "");
        const stored = storedCheckout(nextProfile.id);
        if (stored) {
          setSession(stored.session);
          setPayment(stored.payment);
        }
      })
      .catch(() => { if (active) setLoadFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadAttempt]);

  const reservedOrderId = session?.order.id;
  useEffect(() => {
    setOrderItems(null);
    if (!reservedOrderId) return;
    let active = true;
    loadCustomerOrder(reservedOrderId)
      .then(({ items: reserved }) => { if (active) setOrderItems(reserved); })
      .catch(() => undefined); // sem os itens, o resumo mostra só os totais do pedido
    return () => { active = false; };
  }, [reservedOrderId]);

  useEffect(() => {
    if (!session?.publicKey) return;
    initMercadoPago(session.publicKey, { locale: "pt-BR", advancedFraudPrevention: true });
  }, [session?.publicKey]);

  useEffect(() => {
    if (!profile || !session) return;
    sessionStorage.setItem(
      `gostodumatu:checkout:${profile.id}`,
      JSON.stringify({ session, payment } satisfies StoredCheckout),
    );
  }, [payment, profile, session]);

  useEffect(() => {
    if (!paymentAttemptId || !session || paymentOrderStatus !== "awaiting_payment") return;
    let active = true;
    const timer = window.setInterval(() => {
      void refreshPayment({ orderId: session.order.id, paymentAttemptId })
        .then((next) => { if (active) setPayment(next); })
        .catch(() => undefined);
    }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [paymentAttemptId, paymentOrderStatus, session]);

  useEffect(() => {
    if (
      !session
      || !payment
      || !["paid", "refunded"].includes(payment.orderStatus)
      || clearedOrder.current === session.order.id
    ) return;
    clearedOrder.current = session.order.id;
    if (profile) sessionStorage.removeItem(`gostodumatu:checkout:${profile.id}`);
    clear();
  }, [clear, payment, profile, session]);

  const resetQuote = (nextAddressId: string) => {
    setAddressId(nextAddressId);
    setQuote(null);
    setSelections({});
    checkoutKey.current = crypto.randomUUID();
  };

  const calculateShipping = async () => {
    if (!selectedAddress || items.length === 0) return;
    setBusy("quote");
    try {
      const next = await requestShippingQuote({
        postalCode: selectedAddress.postal_code,
        items: items.map((item) => ({ productId: item.product.id, quantity: item.quantity })),
      });
      setQuote(next);
      setSelections(Object.fromEntries(next.groups.map((group) => [group.producerId, group.options[0]?.serviceId])));
    } catch (error) {
      toast({ title: "Não foi possível calcular o frete", description: apiMessage(error), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const confirmCheckout = async () => {
    if (!quote || !selectedAddress || !hasAllShippingSelections) return;
    setBusy("checkout");
    try {
      const selected = quote.groups.map<ShippingSelection>((group) => ({
        producerId: group.producerId,
        serviceId: selections[group.producerId],
      }));
      const next = await createCheckoutSession({
        quoteSessionId: quote.quoteSessionId,
        addressId: selectedAddress.id,
        idempotencyKey: checkoutKey.current,
        selections: selected,
      });
      setSession(next);
    } catch (error) {
      if (error instanceof CheckoutApiError && error.code === "TERMS_NOT_ACCEPTED") {
        setTermsDialogOpen(true);
        return;
      }
      if (error instanceof CheckoutApiError && ["QUOTE_CHANGED", "QUOTE_EXPIRED", "ADDRESS_QUOTE_MISMATCH"].includes(error.code)) {
        setQuote(null);
        setSelections({});
      }
      toast({ title: "Não foi possível reservar o pedido", description: apiMessage(error), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const applyPayment = (next: PaymentResult) => {
    setPayment(next);
    const message = paymentMessage(next);
    toast({ title: message.title, description: message.description, variant: message.variant });
  };

  const payWithPix = async () => {
    if (!session) return;
    setBusy("pix");
    try {
      applyPayment(await createPixPayment({ orderId: session.order.id, idempotencyKey: pixKey.current }));
    } catch (error) {
      if (error instanceof CheckoutApiError && error.code === "CHECKOUT_EXPIRED") restartCheckout();
      toast({ title: "Não foi possível gerar o Pix", description: apiMessage(error), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const payWithCard = async (formData: CardFormData, additionalData?: CardAdditionalData) => {
    // setBusy só vale no próximo render; o ref barra o duplo clique que geraria duas cobranças.
    if (!session || cardInFlight.current) return;
    cardInFlight.current = true;
    setBusy("card");
    try {
      const paymentTypeId = additionalData?.paymentTypeId;
      if (!paymentTypeId) throw new Error("O Mercado Pago não informou o tipo do cartão.");
      applyPayment(await createCardPayment({
        orderId: session.order.id,
        idempotencyKey: crypto.randomUUID(),
        card: {
          token: formData.token,
          paymentMethodId: formData.payment_method_id,
          paymentTypeId,
          installments: formData.installments,
        },
      }));
    } catch (error) {
      if (error instanceof CheckoutApiError && error.code === "CHECKOUT_EXPIRED") restartCheckout();
      toast({ title: "Não foi possível processar o cartão", description: apiMessage(error), variant: "destructive" });
      throw error;
    } finally {
      cardInFlight.current = false;
      setBusy(null);
    }
  };

  const checkPayment = async () => {
    if (!session || !payment) return;
    setBusy("status");
    try {
      applyPayment(await refreshPayment({ orderId: session.order.id, paymentAttemptId: payment.paymentAttemptId }));
    } catch (error) {
      toast({ title: "Não foi possível consultar o pagamento", description: apiMessage(error), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const copyPix = async () => {
    if (!payment?.payment.qrCode) return;
    try {
      await navigator.clipboard.writeText(payment.payment.qrCode);
      toast({ title: "Código Pix copiado", description: "Cole no aplicativo do seu banco." });
    } catch {
      // Alguns navegadores bloqueiam a área de transferência: o código fica visível no campo abaixo para cópia manual
      toast({ title: "Não foi possível copiar", description: "Toque no código abaixo, selecione tudo e copie.", variant: "destructive" });
    }
  };

  const restartCheckout = () => {
    if (profile) sessionStorage.removeItem(`gostodumatu:checkout:${profile.id}`);
    setSession(null);
    setPayment(null);
    setQuote(null);
    setSelections({});
    checkoutKey.current = crypto.randomUUID();
    pixKey.current = crypto.randomUUID();
  };

  if (loading || (!session && catalogState === "loading")) {
    return (
      <div role="status" className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background text-muted-foreground">
        <LoaderCircle className="h-8 w-8 animate-spin text-primary-text" />
        Carregando pedido…
      </div>
    );
  }

  const finished = payment && ["paid", "refunded"].includes(payment.orderStatus);
  const paymentExpired = payment && ["expired", "cancelled"].includes(payment.orderStatus);
  // A etapa vem do estado existente: sem cotação = endereço, com cotação = frete, com pedido reservado = pagamento
  const step = session ? 3 : quote ? 2 : 1;
  const itemsCents = Math.round(items.reduce((sum, item) => sum + item.product.price * item.quantity, 0) * 100);
  const totalCents = session?.order.totalCents ?? itemsCents + selectedShippingCents;
  const expiresAt = session ? new Date(session.order.expiresAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";

  const summary = (
    <div className="space-y-4">
      {session
        ? orderItems && orderItems.length > 0 && <div className="space-y-3">{orderItems.map((item) => <div key={item.id} className="flex justify-between gap-3 text-sm"><span>{item.quantity}x {item.product_name}</span><span className="shrink-0">{formatCents(item.line_total_cents ?? item.unit_price_cents * item.quantity)}</span></div>)}</div>
        : items.length > 0 && <div className="space-y-3">{items.map((item) => <div key={item.product.id} className="flex justify-between gap-3 text-sm"><span>{item.quantity}x {item.product.name}</span><span className="shrink-0">{formatCents(Math.round(item.product.price * item.quantity * 100))}</span></div>)}</div>}
      <div className="space-y-2 border-t pt-4 text-sm">
        <div className="flex justify-between"><span>Produtos</span><span>{formatCents(session?.order.subtotalCents ?? itemsCents)}</span></div>
        <div className="flex justify-between"><span>Frete</span><span>{quote || session ? formatCents(session?.order.shippingCents ?? selectedShippingCents) : "A calcular"}</span></div>
        <div className="flex justify-between border-t pt-3 text-lg font-bold"><span>Total</span><span className="text-primary-text">{formatCents(totalCents)}</span></div>
      </div>
      {session && !finished && !paymentExpired && <Alert><Clock3 className="h-4 w-4" /><AlertTitle>Estoque reservado</AlertTitle><AlertDescription>Conclua o pagamento até {expiresAt}.</AlertDescription></Alert>}
      <p className="text-xs text-muted-foreground">
        Ao pagar, você concorda com os <Link className="text-primary-text underline" to="/termos">Termos de Uso</Link> e a{" "}
        <Link className="text-primary-text underline" to="/trocas-e-devolucoes">Política de Trocas e Devoluções</Link>.
      </p>
    </div>
  );

  // No celular fica fixo no rodapé, ao alcance do polegar; no desktop volta ao fluxo normal do card
  const actionBar = "fixed inset-x-0 bottom-0 z-40 space-y-2 border-t border-border bg-background/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur lg:static lg:z-auto lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none";

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto max-w-6xl px-4 pb-32 pt-6 sm:pt-10 lg:pb-12">
        <div className="mb-6">
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-primary-text">Compra segura</p>
          <h1 className="font-artisan text-3xl font-bold sm:text-4xl">Finalizar pedido</h1>
        </div>

        {loadFailed ? (
          <Alert variant="destructive" className="mx-auto max-w-2xl">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Não foi possível carregar seus dados</AlertTitle>
            <AlertDescription className="space-y-3"><p>Verifique sua conexão e tente de novo.</p><Button variant="outline" onClick={() => setLoadAttempt((n) => n + 1)}>Tentar novamente</Button></AlertDescription>
          </Alert>
        ) : !session && catalogState === "error" ? (
          <Alert><AlertTitle>Não foi possível atualizar seu carrinho</AlertTitle>
            <AlertDescription><Button variant="outline" onClick={refreshCart}>Tentar novamente</Button></AlertDescription>
          </Alert>
        ) : !session && items.length === 0 ? (
          <Card className="mx-auto max-w-xl text-center">
            <CardHeader><CardTitle>Seu carrinho está vazio</CardTitle><CardDescription>Escolha seus produtos antes de iniciar o checkout.</CardDescription></CardHeader>
            <CardContent><Button asChild><Link to="/produtos">Ver produtos</Link></Button></CardContent>
          </Card>
        ) : !profileIsComplete(profile) ? (
          <Alert variant="destructive" className="mx-auto max-w-2xl">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Complete seus dados pessoais</AlertTitle>
            <AlertDescription className="space-y-3"><p>Nome, telefone e CPF/CNPJ são necessários para emitir o pagamento.</p><Button asChild variant="outline"><Link to="/minha-conta">Ir para Minha conta</Link></Button></AlertDescription>
          </Alert>
        ) : addresses.length === 0 ? (
          <Alert className="mx-auto max-w-2xl">
            <MapPin className="h-4 w-4" />
            <AlertTitle>Cadastre um endereço</AlertTitle>
            <AlertDescription className="space-y-3"><p>Precisamos do destino para calcular o frete.</p><Button asChild variant="outline"><Link to="/minha-conta">Cadastrar endereço</Link></Button></AlertDescription>
          </Alert>
        ) : (
          <>
            {!finished && (
              <ol className="mb-6 grid grid-cols-3 gap-2" aria-label="Etapas do pedido">
                {["Endereço", "Frete", "Pagamento"].map((label, index) => {
                  const n = index + 1;
                  return (
                    <li key={label} aria-current={n === step ? "step" : undefined} className="space-y-1.5">
                      <div className={`h-1.5 rounded-full ${n <= step ? "bg-primary" : "bg-muted"}`} />
                      <p className={`text-xs font-medium sm:text-sm ${n === step ? "text-foreground" : "text-muted-foreground"}`}>
                        <span className="sr-only">Etapa {n} de 3: </span>{label}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}

            {/* Resumo recolhido no topo, só no celular */}
            <Collapsible className="mb-6 rounded-lg border bg-card lg:hidden">
              <CollapsibleTrigger className="group flex w-full items-center justify-between p-4 text-sm font-medium">
                <span className="flex items-center gap-2">Resumo do pedido<ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" /></span>
                <span className="font-bold text-primary-text">{formatCents(totalCents)}</span>
              </CollapsibleTrigger>
              <CollapsibleContent className="px-4 pb-4">{summary}</CollapsibleContent>
            </Collapsible>

            <div className="grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.8fr)]">
              <div className="space-y-6">
                {step === 1 && (
                  <Card>
                    <CardHeader><CardTitle className="flex items-center gap-2 font-artisan"><MapPin className="h-5 w-5 text-primary-text" />Endereço de entrega</CardTitle></CardHeader>
                    <CardContent>
                      <RadioGroup value={addressId} onValueChange={resetQuote} disabled={busy !== null} className="space-y-3">
                        {addresses.map((address) => (
                          <Label key={address.id} htmlFor={`address-${address.id}`} className="flex cursor-pointer items-start gap-3 rounded-lg border p-4 hover:bg-muted/30 has-[:checked]:border-primary">
                            <RadioGroupItem id={`address-${address.id}`} value={address.id} className="mt-1" />
                            <span><span className="flex items-center gap-2 font-medium">{address.label}{address.is_default && <Badge variant="secondary">Principal</Badge>}</span><span className="mt-1 block text-sm font-normal text-muted-foreground">{addressText(address)}</span></span>
                          </Label>
                        ))}
                      </RadioGroup>
                      <Link to="/minha-conta" className="mt-3 inline-block text-sm text-primary-text underline">Gerenciar endereços</Link>
                      <div className={`${actionBar} lg:mt-6`}>
                        <Button onClick={calculateShipping} disabled={!addressId || busy !== null} size="lg" className="w-full">
                          {busy === "quote" ? <LoaderCircle className="animate-spin" /> : <Truck />} Calcular frete e continuar
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {step === 2 && quote && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 font-artisan"><Truck className="h-5 w-5 text-primary-text" />Opções de envio</CardTitle>
                      <CardDescription>Há uma remessa separada para cada produtor.</CardDescription>
                      {selectedAddress && (
                        <div className="flex items-start justify-between gap-3 rounded-lg bg-muted/50 p-3 text-sm">
                          <span className="min-w-0"><span className="font-medium">Entregar em: </span><span className="text-muted-foreground">{addressText(selectedAddress)}</span></span>
                          <button type="button" onClick={() => resetQuote(addressId)} disabled={busy !== null} className="shrink-0 font-medium text-primary-text underline">Alterar</button>
                        </div>
                      )}
                    </CardHeader>
                    <CardContent className="space-y-6">
                      {quote.groups.map((group) => (
                        <div key={group.producerId} className="space-y-3">
                          <div><h3 className="font-semibold">{group.producerName}</h3><p className="text-sm text-muted-foreground">{group.items.map((item) => `${item.quantity}x ${item.name}`).join(", ")}</p></div>
                          <RadioGroup value={String(selections[group.producerId] ?? "")} onValueChange={(value) => setSelections((current) => ({ ...current, [group.producerId]: Number(value) }))}>
                            {group.options.map((option) => (
                              <Label key={option.serviceId} htmlFor={`shipping-${group.producerId}-${option.serviceId}`} className="flex cursor-pointer items-center gap-3 rounded-lg border p-4 hover:bg-muted/30 has-[:checked]:border-primary">
                                <RadioGroupItem id={`shipping-${group.producerId}-${option.serviceId}`} value={String(option.serviceId)} />
                                <span className="min-w-0 flex-1"><span className="block font-medium">{option.carrier.name} — {option.serviceName}</span><span className="text-sm font-normal text-muted-foreground">{option.deliveryDays === null ? "Prazo informado após a postagem" : `Até ${option.deliveryDays} dias úteis`}</span></span>
                                <span className="font-semibold text-primary-text">{formatCents(option.priceCents)}</span>
                              </Label>
                            ))}
                          </RadioGroup>
                        </div>
                      ))}
                      <div className={actionBar}>
                        <div className="flex items-baseline justify-between text-sm lg:hidden"><span className="text-muted-foreground">Total com frete</span><span className="text-base font-bold text-primary-text">{formatCents(totalCents)}</span></div>
                        <Button onClick={confirmCheckout} disabled={!hasAllShippingSelections || busy !== null} size="lg" className="w-full">
                          {busy === "checkout" ? <LoaderCircle className="animate-spin" /> : <PackageCheck />} Ir para pagamento
                        </Button>
                        <p className="text-center text-xs text-muted-foreground">O frete será conferido novamente antes de reservar o estoque.</p>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {session && !finished && !paymentExpired && (
                  <Card>
                    <CardHeader><CardTitle className="font-artisan">Pagamento</CardTitle><CardDescription>Pedido #{session.order.number}. A reserva expira às {expiresAt}.</CardDescription></CardHeader>
                    <CardContent>
                      {payment?.orderStatus === "payment_failed" && (
                        <Alert variant="destructive" className="mb-4"><AlertCircle className="h-4 w-4" /><AlertTitle>Pagamento não aprovado</AlertTitle><AlertDescription>Você pode tentar novamente com outro cartão enquanto a reserva estiver ativa.</AlertDescription></Alert>
                      )}
                      <Tabs defaultValue={payment?.payment.challengeUrl ? "card" : "pix"}>
                        <TabsList className="grid h-auto w-full grid-cols-2 p-1"><TabsTrigger value="pix" className="h-11">Pix</TabsTrigger><TabsTrigger value="card" className="h-11">Cartão</TabsTrigger></TabsList>
                        <TabsContent value="pix" className="pt-4">
                          {payment?.payment.paymentMethod === "pix" && payment.payment.qrCode ? (
                            <div className="space-y-4 text-center">
                              {/* No celular o cliente paga no mesmo aparelho: "copiar" vem antes do QR Code */}
                              <Button onClick={copyPix} size="lg" className="w-full sm:w-auto"><Copy />Copiar código Pix</Button>
                              <p className="text-sm text-muted-foreground">Cole o código no aplicativo do seu banco, ou leia o QR Code de outro aparelho.</p>
                              <div className="space-y-1 text-left">
                                <Label htmlFor="pix-code" className="text-xs text-muted-foreground">Código Pix (copia e cola)</Label>
                                <textarea id="pix-code" readOnly rows={3} value={payment.payment.qrCode} onFocus={(e) => e.currentTarget.select()} className="w-full resize-none rounded-md border border-input bg-muted/40 p-2 font-mono text-xs break-all" />
                              </div>
                              <div className="mx-auto w-fit rounded-xl border bg-white p-4"><QRCodeSVG value={payment.payment.qrCode} size={200} level="M" /></div>
                              <Button variant="outline" onClick={checkPayment} disabled={busy !== null} className="w-full sm:w-auto">{busy === "status" ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}Verificar pagamento</Button>
                              {payment.payment.ticketUrl && <a className="block text-sm text-primary-text underline" href={payment.payment.ticketUrl} target="_blank" rel="noreferrer">Abrir instruções do Mercado Pago</a>}
                            </div>
                          ) : (
                            <div className="space-y-4"><p className="text-sm text-muted-foreground">O QR Code será válido durante o período da reserva.</p><Button onClick={payWithPix} disabled={busy !== null} className="w-full" size="lg">{busy === "pix" ? <LoaderCircle className="animate-spin" /> : null}Gerar Pix</Button></div>
                          )}
                        </TabsContent>
                        <TabsContent value="card" className="pt-4">
                          {payment?.payment.challengeUrl ? (
                            <div className="space-y-3"><Alert><Clock3 className="h-4 w-4" /><AlertTitle>Confirme com seu banco</AlertTitle><AlertDescription>Conclua a autenticação abaixo. A confirmação será consultada automaticamente.</AlertDescription></Alert>
                              {/* Validar estas permissões com um desafio 3DS real no sandbox. */}
                              <iframe sandbox="allow-scripts allow-forms allow-same-origin allow-popups allow-top-navigation-by-user-activation" referrerPolicy="no-referrer" title="Autenticação do cartão" src={payment.payment.challengeUrl} className="h-[520px] w-full rounded-lg border" /></div>
                          ) : (
                            <div className={busy === "card" ? "pointer-events-none opacity-70" : ""}>
                              <CardForm initialization={cardInitialization} onSubmit={payWithCard} />
                            </div>
                          )}
                        </TabsContent>
                      </Tabs>
                    </CardContent>
                  </Card>
                )}

                {session && paymentExpired && (
                  <Card>
                    <CardContent className="space-y-4 py-8 text-center">
                      <Clock3 className="mx-auto h-12 w-12 text-muted-foreground" />
                      {payment.orderStatus === "cancelled"
                        ? <div><h2 className="font-artisan text-2xl font-bold">Pagamento cancelado</h2><p className="mt-2 text-muted-foreground">Este pedido foi cancelado e os produtos voltaram ao estoque. Calcule o frete novamente para criar outro pedido.</p></div>
                        : <div><h2 className="font-artisan text-2xl font-bold">A reserva expirou</h2><p className="mt-2 text-muted-foreground">Os produtos voltaram ao estoque. Calcule o frete novamente para criar outro pedido.</p></div>}
                      <Button onClick={restartCheckout}>Refazer checkout</Button>
                    </CardContent>
                  </Card>
                )}

                {session && finished && (
                  <Card className="border-primary/30 text-center">
                    <CardContent className="space-y-4 py-10">
                      {payment.orderStatus === "paid" ? <CheckCircle2 className="mx-auto h-14 w-14 text-primary-text" /> : <AlertCircle className="mx-auto h-14 w-14 text-destructive" />}
                      <div><h2 className="font-artisan text-2xl font-bold">{payment.orderStatus === "paid" ? "Pedido confirmado!" : "Pagamento devolvido"}</h2><p className="mt-2 text-muted-foreground">{payment.orderStatus === "paid" ? "Você pode acompanhar a preparação e o envio em Minha conta." : "Não havia mais estoque disponível quando o pagamento foi confirmado."}</p></div>
                      <Button asChild><Link to={`/minha-conta/pedidos/${session.order.id}`}>Acompanhar pedido</Link></Button>
                    </CardContent>
                  </Card>
                )}
              </div>

              <aside className="hidden lg:block">
                <Card className="lg:sticky lg:top-24">
                  <CardHeader><CardTitle className="font-artisan">Resumo</CardTitle></CardHeader>
                  <CardContent>{summary}</CardContent>
                </Card>
              </aside>
            </div>
          </>
        )}
      </main>
      <TermsAcceptanceDialog
        open={termsDialogOpen}
        cancelLabel="Agora não"
        onCancel={() => setTermsDialogOpen(false)}
        onAccepted={() => {
          setTermsDialogOpen(false);
          if (!mounted.current) return;
          toast({ title: "Aceite registrado", description: "Reservando seu pedido…" });
          void confirmCheckout();
        }}
      />
      <div className="hidden lg:block"><Footer /></div>
    </div>
  );
}
