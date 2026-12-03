import { Link } from "react-router-dom";
import LegalPage from "@/components/LegalPage";
import { LEGAL } from "@/lib/legal";

const retentionPeriods = [
  ["Pedidos (nome, CPF/CNPJ, itens e valores)", "5 anos após o ano da compra", "Obrigações fiscais (CTN) e defesa em reclamações (art. 27 do CDC)"],
  ["Endereço e telefone da entrega", "Até 90 dias após a entrega. Quando o rastreio não confirma a entrega, até 135 dias após o pagamento. Depois, ficam apenas cidade e UF.", "Trocas e devoluções"],
  ["Registros de acesso à conta (IP, data, hora e navegador)", "6 meses", "Art. 15 do Marco Civil da Internet"],
  ["Cotações de frete e notificações de pagamento", "90 dias", "Operação dos pedidos"],
  ["Conta do cliente", "Até o pedido de exclusão", "Execução do contrato"],
];

export default function PrivacyPolicy() {
  const privacyEmail = <a href={`mailto:${LEGAL.emailPrivacidade}`}>{LEGAL.emailPrivacidade}</a>;

  return (
    <LegalPage title="Política de Privacidade">
      <section>
        <h2>Quem cuida dos seus dados</h2>
        <p>O controlador dos dados da {LEGAL.marca} é {LEGAL.razaoSocial}, documento {LEGAL.documento}, com endereço em {LEGAL.endereco}. Nossa plataforma intermedeia a compra. Os produtores vendem os produtos, e a plataforma recebe o pagamento e repassa o valor a eles.</p>
      </section>
      <section>
        <h2>Quais dados coletamos</h2>
        <ul>
          <li>No cadastro, você informa nome, e-mail e senha. O provedor de autenticação guarda a senha.</li>
          <li>Se escolher entrar com o Google, recebemos nome, e-mail e foto do perfil.</li>
          <li>Em Minha conta, você informa telefone, CPF ou CNPJ e endereços de entrega.</li>
          <li>Registramos os itens de cada pedido, os valores e a situação da compra.</li>
          <li>Ao pagar com cartão, você informa os dados diretamente ao Mercado Pago, que gera um código (token) para processar a compra. Os dados completos do cartão nunca passam pelos nossos servidores.</li>
          <li>Para cumprir o Marco Civil da Internet, guardamos por seis meses a data, a hora e o endereço IP dos acessos à conta, como login, compras, acesso ao painel e solicitações de exportação de dados ou exclusão da conta. Registramos também a identificação do navegador quando disponível. Após esse prazo, apagamos esses registros na rotina diária de exclusão.</li>
        </ul>
      </section>
      <section>
        <h2>Avaliações de produtos</h2>
        <p>Ao avaliar um produto entregue, você publica a nota, o comentário e as fotos que escolher enviar. A vitrine exibe seu primeiro nome e a inicial do último sobrenome, como “Maria S.”. Você pode editar ou apagar sua avaliação no detalhe do pedido, em Minha conta.</p>
      </section>
      <section>
        <h2>Para que usamos os dados</h2>
        <p>Usamos as seguintes bases legais do art. 7º da Lei Geral de Proteção de Dados (LGPD).</p>
        <ul>
          <li>Para processar a compra, o pagamento e a entrega, a base é a execução do contrato.</li>
          <li>Para emitir notas e cumprir obrigações fiscais, a base é o cumprimento de obrigação legal.</li>
          <li>Para proteger sua conta e prevenir fraudes, a base é o legítimo interesse em manter a operação segura.</li>
          <li>Se passarmos a enviar comunicações de marketing, pediremos antes o seu consentimento.</li>
        </ul>
      </section>
      <section>
        <h2>Com quem compartilhamos os dados</h2>
        <ul>
          <li>O Mercado Pago recebe nome, e-mail, CPF e valor para processar o pagamento.</li>
          <li>O Melhor Envio e as transportadoras recebem nome, telefone, e-mail, CPF ou CNPJ e endereço para calcular o frete e realizar a entrega.</li>
          <li>Cada produtor recebe nome, telefone e endereço do comprador para entregar apenas os pedidos pagos que lhe correspondem.</li>
          <li>O Supabase mantém o banco de dados, a autenticação e os arquivos.</li>
          <li>A Vercel hospeda o site e processa os acessos às páginas.</li>
          <li>O ViaCEP recebe o CEP digitado no cadastro de endereço para preencher rua, bairro, cidade e estado automaticamente.</li>
          <li>A Cloudflare (Turnstile) verifica, no login, no cadastro e na recuperação de senha, se o acesso é de uma pessoa. Para isso, analisa sinais técnicos do navegador, como o IP.</li>
          <li>O Google participa da autenticação quando você escolhe entrar com sua conta Google.</li>
          <li>O Resend envia e-mails transacionais, como avisos sobre sua compra.</li>
        </ul>
      </section>
      <section>
        <h2>Processamento fora do Brasil</h2>
        <p>Supabase, Vercel e Google podem processar dados em outros países. Essas transferências seguem as condições do art. 33 da LGPD e as cláusulas contratuais de proteção de dados desses provedores.</p>
      </section>
      <section>
        <h2>Por quanto tempo guardamos os dados</h2>
        {/* Celular: um bloco por dado (três colunas ficavam estreitas demais em 360px); telas maiores: tabela */}
        <ul className="!list-none !space-y-0 divide-y !pl-0 text-sm sm:hidden">
          {retentionPeriods.map(([data, period, reason]) => (
            <li key={data} className="py-3">
              <p className="font-medium text-foreground">{data}</p>
              <p><span className="font-medium">Prazo:</span> {period}</p>
              <p><span className="font-medium">Motivo:</span> {reason}</p>
            </li>
          ))}
        </ul>
        <table className="hidden w-full border-collapse sm:table text-left text-sm [&_td]:border-b [&_td]:py-2 [&_td]:pr-2 [&_td]:align-top [&_th]:border-b [&_th]:py-2">
          <caption className="sr-only">Prazos de retenção por tipo de dado</caption>
          <thead><tr><th scope="col">Dado</th><th scope="col">Prazo</th><th scope="col">Motivo</th></tr></thead>
          <tbody>{retentionPeriods.map(([data, period, reason]) => (
            <tr key={data}><td>{data}</td><td>{period}</td><td>{reason}</td></tr>
          ))}</tbody>
        </table>
      </section>
      <section>
        <h2>Armazenamento local e cookies</h2>
        <p>Guardamos no navegador apenas o necessário para manter a sessão de login, o carrinho, os favoritos e a sessão do checkout. O Turnstile pode usar armazenamento técnico próprio durante a verificação. Não usamos ferramentas de análise de audiência nem pixels de anúncios. As fontes do site são servidas pelo próprio site; nenhum dado é enviado ao Google para carregá-las.</p>
      </section>
      <section>
        <h2>Segurança</h2>
        <p>Restringimos o acesso aos dados às pessoas e aos serviços que precisam deles para atender você e operar a loja. Se suspeitar de uso indevido, avise pelo canal de privacidade abaixo.</p>
      </section>
      <section>
        <h2>Seus direitos</h2>
        <p>Você pode pedir confirmação de que tratamos seus dados, acesso, correção, anonimização, bloqueio ou eliminação, conforme o art. 18 da LGPD. Também pode solicitar portabilidade, saber com quem compartilhamos os dados e revogar um consentimento. Para fazer um pedido, escreva para {privacyEmail}. Respondemos em até 15 dias. Você também pode baixar seus dados ou excluir sua conta em <Link to="/minha-conta#privacidade">Minha conta → Privacidade e dados</Link>.</p>
      </section>
      <section>
        <h2>Encarregado e canal de privacidade</h2>
        <p>Encaminhe dúvidas e solicitações a {LEGAL.encarregado} pelo e-mail {privacyEmail}.</p>
      </section>
      <section>
        <h2>Menores de idade</h2>
        <p>O site se destina a pessoas com 18 anos ou mais.</p>
      </section>
      <section>
        <h2>Alterações desta política</h2>
        <p>Publicamos as alterações nesta página. A data da versão vigente é {LEGAL.versao}.</p>
      </section>
    </LegalPage>
  );
}
