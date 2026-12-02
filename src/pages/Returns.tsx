import LegalPage from "@/components/LegalPage";
import { LEGAL } from "@/lib/legal";

export default function Returns() {
  return (
    <LegalPage title="Política de Trocas e Devoluções">
      <section>
        <h2>Como solicitar</h2>
        <p>Escreva para <a href={`mailto:${LEGAL.emailContato}`}>{LEGAL.emailContato}</a> com o número do pedido e indique quais itens deseja trocar ou devolver. A {LEGAL.marca} orienta você sobre o envio e paga sempre o frete da devolução.</p>
      </section>
      <section>
        <h2>Se você mudou de ideia</h2>
        <p>Você tem 7 dias corridos a partir do recebimento para desistir da compra, sem precisar justificar (art. 49 do CDC). Para devolver um produto perecível por arrependimento, mantenha a embalagem lacrada e o produto sem consumo.</p>
      </section>
      <section>
        <h2>Se o produto chegou com problema</h2>
        <p>Se o item veio com defeito, estragado ou diferente do pedido, avise o quanto antes. De preferência, escreva em até 48 horas e envie fotos para agilizar o atendimento. Mesmo que tenha aberto a embalagem para identificar o problema, entre em contato.</p>
        <p className="mt-2">As 48 horas são uma preferência de atendimento. A garantia legal para reclamar de vícios em produtos não duráveis é de 30 dias a partir da entrega. Se o defeito estava oculto, o prazo começa quando ele se torna evidente (art. 26 do CDC).</p>
      </section>
      <section>
        <h2>Reembolso</h2>
        <p>O reembolso é feito pelo mesmo meio de pagamento, por devolução do Pix ou estorno no cartão, em até 7 dias úteis após a aprovação. No exercício do direito de arrependimento, providenciamos de imediato a devolução integral dos valores pagos, inclusive o frete.</p>
      </section>
      <section>
        <h2>Pedidos de vários produtores</h2>
        <p>Cada pacote é tratado separadamente. Para o arrependimento, conte os 7 dias a partir do recebimento do pacote que contém o item.</p>
      </section>
      <section><h2>Vigência</h2><p>Esta política está em vigor desde {LEGAL.versao}.</p></section>
    </LegalPage>
  );
}
