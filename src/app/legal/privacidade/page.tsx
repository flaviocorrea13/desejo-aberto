export const metadata = { title: 'Política de privacidade' };

export default function PrivacidadePage() {
  return (
    <>
      <h1>Política de privacidade</h1>
      <p>
        O Desejo Aberto existe para casais adultos conversarem sobre fantasias com privacidade. Esta
        política explica o que coletamos, por quê, e o que nunca fazemos com os seus dados.
      </p>

      <h2>1. Dado sensível, por definição</h2>
      <p>
        A sua vida sexual é <strong>dado pessoal sensível</strong> nos termos da LGPD (Lei
        13.709/2018). Tratamos suas respostas com o cuidado que a lei exige: finalidade específica,
        base legal de consentimento e proteção reforçada.
      </p>

      <h2>2. O que coletamos</h2>
      <ul>
        <li>
          <strong>E-mail</strong> e um <strong>PIN de 6 dígitos</strong> (armazenado como hash
          Argon2id, nunca em texto claro) para autenticação.
        </li>
        <li>
          <strong>Confirmação de 18+</strong> e data/hora do aceite.
        </li>
        <li>
          <strong>Respostas das cartas</strong>: decisão, intensidade, papel e nível de realidade,
          cifrados com AES-256-GCM antes de serem gravados.
        </li>
        <li>
          <strong>Acordos do casal</strong>: limites, regras, proteção/saúde, palavra de parada e
          cuidado do depois, também cifrados com AES-256-GCM.
        </li>
        <li>
          <strong>Dados do casal</strong>: código de convite (apenas o hash), matches e acordos.
        </li>
        <li>
          <strong>Inscrição de push</strong>, se você ativar notificações (endpoint e chaves do
          navegador).
        </li>
        <li>
          <strong>Registros técnicos mínimos</strong> para segurança: contadores de tentativas e
          janelas de rate limit por e-mail/IP. Não guardamos IP junto das suas respostas.
        </li>
      </ul>

      <h2>3. O que nunca fazemos</h2>
      <ul>
        <li>Não mostramos a sua resposta individual ao seu par, em nenhuma tela, API ou log.</li>
        <li>Não enviamos título de carta, categoria ou resposta em notificações ou e-mails.</li>
        <li>Não vendemos, alugamos ou compartilhamos dados com anunciantes.</li>
        <li>Não usamos analytics de terceiros, pixels ou rastreadores de publicidade.</li>
        <li>Não pedimos nome real, foto, localização ou contatos.</li>
      </ul>

      <h2>4. Como o match é calculado</h2>
      <p>
        O cálculo acontece <strong>exclusivamente no servidor</strong>. As duas respostas são
        decifradas em memória, comparadas e o resultado é apenas &quot;combina / não combina&quot;.
        O que não combina não é armazenado como resultado e nunca é exibido. Quem marca{' '}
        <strong>Passo</strong> não é exposto e não gera aviso de rejeição.
      </p>

      <h2>5. Compartilhamento necessário</h2>
      <p>
        Usamos provedores de infraestrutura para hospedar o app e o banco de dados e, se configurado,
        um provedor de e-mail transacional para o link de recuperação de PIN e o serviço de push do
        seu navegador. Esses provedores processam dados apenas para entregar o serviço. O e-mail de
        recuperação contém somente o link — nada sobre suas respostas.
      </p>

      <h2>6. Retenção e exclusão</h2>
      <p>
        Mantemos seus dados enquanto a conta existir. O botão <strong>Apagar tudo</strong> remove
        conta, sessões, respostas, matches e acordos. Se o espaço tem outra pessoa, o espaço inteiro
        é encerrado e os dados compartilhados do casal são apagados, porque pertencem ao casal.
        Rotinas de backup podem reter cópias por um período curto e limitado, com acesso restrito.
      </p>

      <h2>7. Seus direitos</h2>
      <p>
        Você pode acessar, corrigir e apagar seus dados dentro do próprio app. Para outras
        solicitações previstas na LGPD, use o canal de contato informado na instalação deste serviço.
        Responderemos nos prazos legais.
      </p>

      <h2>8. Segurança</h2>
      <ul>
        <li>Respostas cifradas em repouso com chave fora do banco de dados.</li>
        <li>Sessões com token aleatório, hash no servidor e cookie HttpOnly.</li>
        <li>Rate limit e bloqueio progressivo contra tentativas de PIN.</li>
        <li>PIN com Argon2id e salt individual; PINs triviais são recusados.</li>
        <li>Headers restritivos, sem scripts de terceiros.</li>
      </ul>

      <p>
        A criptografia protege contra vazamento do banco de dados, mas não é ponta a ponta: o
        servidor precisa decifrar as respostas e os acordos para calcular o match e exibir o seu
        conteúdo. A chave fica fora do banco. Se ela for perdida, respostas e acordos ficam
        irrecuperáveis; se vazar junto com o banco, a criptografia é anulada.
      </p>

      <h2>9. Adultos apenas</h2>
      <p>
        O app é exclusivo para maiores de 18 anos. Não há qualquer conteúdo envolvendo menores,
        coerção ou pessoas reais citadas. Terceiros não estão no app: qualquer encontro com outra
        pessoa é combinado e consentido fora dele.
      </p>

      <h2>10. Mudanças</h2>
      <p>
        Se esta política mudar de forma relevante, o app avisará antes de aplicar a mudança. A versão
        vigente é sempre a publicada nesta página.
      </p>
    </>
  );
}
