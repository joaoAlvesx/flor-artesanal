import { useEffect, useState } from "react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadAttention } from "@/lib/attention";
import { formatCents } from "@/lib/customer";
import { melhorEnvioAttention } from "@/lib/melhorEnvioAttention";
import type { MelhorEnvioConnectionStatus } from "@/lib/melhorEnvio";

const dateFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export default function AdminAttention({ melhorEnvio, melhorEnvioFailed }: { melhorEnvio: MelhorEnvioConnectionStatus | null; melhorEnvioFailed: boolean }) {
  const shipping = melhorEnvioAttention(melhorEnvio);
  const [data, setData] = useState<Awaited<ReturnType<typeof loadAttention>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    loadAttention().then(result => { if (active) setData(result); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  if (failed) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Não foi possível consultar as pendências.</AlertTitle>
        <Button type="button" variant="outline" className="mt-2" onClick={() => {
          setFailed(false);
          setAttempt(current => current + 1);
        }}>
          Tentar novamente
        </Button>
      </Alert>
    );
  }
  if (!data) return <p role="status">Consultando pendências…</p>;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="font-artisan">Integração de frete</CardTitle></CardHeader>
        <CardContent>
          {shipping ? (
            <div className="space-y-1">
              <Badge variant={shipping.severity === "error" ? "destructive" : "secondary"}>{shipping.severity === "error" ? "Frete parado" : "Atenção"}</Badge>
              <p className="font-medium">{shipping.title}</p>
              <p>{shipping.description}</p>
            </div>
          ) : melhorEnvioFailed ? <p>Não foi possível consultar o Melhor Envio. Confira em Integrações.</p>
            : !melhorEnvio ? <p role="status">Consultando o Melhor Envio…</p>
            : melhorEnvio.mock ? <p>Melhor Envio em modo simulado (ambiente local).</p>
            : melhorEnvio.connection && <p>Autorização válida até {dateFormat.format(new Date(melhorEnvio.connection.refresh_expires_at))}.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="font-artisan">Estornos pendentes ou com erro</CardTitle></CardHeader>
        <CardContent>
          {data.refunds.length === 0 ? <p>Nenhum estorno requer atenção.</p> : (
            <ul className="divide-y">{data.refunds.map(refund => {
              const paymentId = refund.payment_attempts?.provider_payment_id ?? refund.payment_attempts?.provider_order_id;
              return (
                <li key={refund.id} className="space-y-1 py-3">
                  <p className="font-medium">Pedido #{refund.orders?.order_number} · {formatCents(refund.amount_cents)}</p>
                  <Badge variant={refund.status === "error" ? "destructive" : "secondary"}>{refund.status === "error" ? "Erro" : "Pendente"}</Badge>
                  <p>{refund.reason || "Motivo não informado"}</p>
                  <p className="text-sm text-muted-foreground">{dateFormat.format(new Date(refund.created_at))}</p>
                  {paymentId && <a className="text-sm text-primary-text underline" href={`https://www.mercadopago.com.br/activities/detail/${encodeURIComponent(paymentId)}`} target="_blank" rel="noopener noreferrer">Ver no Mercado Pago</a>}
                </li>
              );
            })}</ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="font-artisan">Eventos sinalizados nos últimos 30 dias</CardTitle></CardHeader>
        <CardContent>
          {data.events.length === 0 ? <p>Nenhum evento sinalizado neste período.</p> : (
            <ul className="divide-y">{data.events.map(event => (
              <li key={event.id} className="py-3">
                <p>Pedido #{event.orders?.order_number} · {event.event_type}</p>
                <p className="text-sm text-muted-foreground">{dateFormat.format(new Date(event.created_at))}</p>
              </li>
            ))}</ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
