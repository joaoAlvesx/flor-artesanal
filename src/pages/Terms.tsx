import { Link } from "react-router-dom";
import LegalPage from "@/components/LegalPage";
import { LEGAL } from "@/lib/legal";

export default function Terms() {
  return (
    <LegalPage title="Termos de Uso">
      <section>
        <h2>Quem vende e quem atende</h2>
        <p>A {LEGAL.marca} é uma plataforma intermediadora operada por {LEGAL.razaoSocial}, documento {LEGAL.documento}, com endereço em {LEGAL.endereco}. Os produtores vendem seus próprios produtos. A plataforma mantém a vitrine, recebe o pagamento, repassa o valor ao produtor e atende você durante e depois da compra.</p>
      </section>
      <section>
        <h2>Cadastro e conta</h2>
        <p>Para comprar, você precisa ter 18 anos ou mais. Informe dados verdadeiros, mantenha o endereço de entrega atualizado e guarde sua senha em segurança.</p>
      </section>
      <section>
        <h2>Preços e disponibilidade</h2>
        <p>Confira o preço e o estoque no checkout, onde ambos são confirmados. Quando a reserva é feita, os itens ficam separados por 30 minutos para você concluir o pagamento.</p>
      </section>
      <section>
        <h2>Pagamento</h2>
        <p>Você pode pagar por Pix ou cartão pelo Mercado Pago. As condições de parcelamento aparecem no checkout antes da confirmação. A {LEGAL.marca} recebe o pagamento e repassa a cada produtor o valor correspondente à sua venda.</p>
      </section>
      <section>
        <h2>Frete e entrega</h2>
        <p>Cada produtor envia seu próprio pacote. Por isso, o frete é calculado por produtor e os pacotes podem chegar em dias diferentes. O prazo depende da transportadora escolhida para cada envio.</p>
      </section>
      <section>
        <h2>Cancelamento, trocas e reembolso</h2>
        <p>Consulte os prazos e veja como fazer seu pedido na <Link to="/trocas-e-devolucoes">Política de Trocas e Devoluções</Link>.</p>
      </section>
      <section>
        <h2>Responsabilidades</h2>
        <p>Cada produtor responde pela origem, qualidade, descrição e envio do que vende. A plataforma responde pelos serviços de intermediação e acompanha a solução de problemas com o pedido. Você pode procurar nosso atendimento em <a href={`mailto:${LEGAL.emailContato}`}>{LEGAL.emailContato}</a>. Seus direitos previstos no Código de Defesa do Consumidor (CDC) são preservados.</p>
      </section>
      <section>
        <h2>Propriedade intelectual</h2>
        <p>As marcas, fotos e textos da loja pertencem à plataforma, aos produtores ou a seus respectivos titulares. Para reutilizá-los, peça autorização ao titular, salvo nos usos permitidos por lei.</p>
      </section>
      <section>
        <h2>Lei aplicável e foro</h2>
        <p>Aplica-se a legislação brasileira. Se você é consumidor, pode recorrer ao foro do seu domicílio, conforme o CDC. Para relações que não sejam de consumo, o foro escolhido é {LEGAL.foro}, respeitadas as regras legais de competência.</p>
      </section>
      <section><h2>Vigência</h2><p>Estes termos estão em vigor desde {LEGAL.versao}.</p></section>
    </LegalPage>
  );
}
