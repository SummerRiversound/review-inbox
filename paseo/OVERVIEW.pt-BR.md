# Caixa de revisões

A Caixa de revisões lista os pull requests do GitHub que aguardam a sua revisão, os seus próprios pull requests abertos com o próximo passo de cada um, e as issues atribuídas a você ou que mencionam você. Cada solicitação de revisão vem com um resumo curto, para que você escolha o que revisar primeiro sem abrir o GitHub.

## O que você vê

- **O painel da caixa.** Abra-o pelo Explorer ou pela barra lateral. A aba Para revisar agrupa as solicitações diretas a você, as solicitações à sua equipe e os rascunhos; a aba Meu trabalho reúne seus pull requests, suas issues e os lugares que referenciaram seu trabalho nos últimos 30 dias. Cada linha mostra a origem, o título, uma linha de resumo e há quanto tempo aguarda, na cor de aviso a partir de 3 dias e na cor de perigo a partir de 14. Cada grupo recolhe pelo cabeçalho. Ao pressionar uma linha, ela abre o resumo, o motivo da mudança, o impacto com os riscos marcados e os botões. Seus pull requests são agrupados por de quem é a vez: minha vez, pronto para merge, vez dos revisores, rascunhos. Cada um começa pelo próximo passo e mostra seus dados em chips pequenos: aprovações contadas, threads abertas, CI e branch; aberto, lista cada revisor e as condições da regra de merge, atendidas ou não. O ícone de controles deslizantes no topo escolhe o que as linhas mostram: Simples, Completa, ou, uma a uma, as partes Resumo, Motivo e impacto, CI e threads e Autor e tamanho.
- **A revisão automática de relance.** Uma linha acima das abas indica se a revisão automática está ligada, com qual revisor, quantas revisões ela iniciou hoje em relação ao limite diário e o que está fazendo agora. Ao pressioná-la, aparecem todas as opções com que ela roda e um botão para as configurações; uma engrenagem ao lado de atualizar também as abre.
- **Botões que passam o trabalho ao seu agente.** Revisar com o Claude, Responder comentários, Corrigir CI, Resolver conflito e Trabalhar nisto colocam um pedido no campo de mensagem do agente em foco. Nada é enviado até que você envie.
- **Uma contagem na barra lateral.** A linha Caixa de revisões conta as solicitações que aguardam você, colorida pela espera mais longa, e abre a caixa em tela própria.
- **Uma mesa de revisão em tela própria.** Em uma janela larga, a tela da caixa mantém as duas abas do painel e mostra três colunas: as seções da aba com suas contagens, todas as linhas da aba agrupadas por seção, e a linha escolhida por inteiro. Cada seção recolhe pelo cabeçalho, e pressionar uma seção à esquerda leva a lista até ela, abrindo-a se estiver recolhida. Um campo de busca procura nas duas abas. Em uma janela mais estreita, a linha abre no lugar da lista; no celular, a tela é a lista recolhível do painel.
- **Estado da revisão nos seus workspaces.** Um workspace cujo branch é um dos seus pull requests abertos mostra um selo na linha da barra lateral quando foram pedidas mudanças, quando foi aprovado ou quando chegaram revisões desde o seu último commit. Cada agente desse workspace ganha um botão acima do campo de mensagem que lista essas revisões com a primeira linha de cada uma, e Responder a estas revisões coloca o pedido no campo de mensagem desse agente.
- **Avisos de novas solicitações.** Cada nova solicitação de revisão é avisada uma vez: como notificação do dispositivo no Paseo 0.18 ou posterior, ou como toast no aplicativo antes disso. Ao pressionar a notificação do dispositivo, a caixa abre naquela solicitação, expandida e brevemente destacada. Os rascunhos são avisados quando ficam prontos.

## Como funciona

1. A cada 10 minutos, ou quando você pressiona atualizar, o plugin lê suas listas do GitHub com o comando `gh` na máquina do daemon.
2. Para cada solicitação de revisão, o Claude Sonnet escreve um resumo em três partes por meio do comando `claude`. Quando sua revisão é pedida de novo, ele também diz o que mudou desde a sua última revisão.
3. A revisão automática, quando você a liga, revisa as solicitações feitas diretamente a você, uma de cada vez, depois que o último commit se estabiliza pelo tempo de espera que você definiu, até um limite diário. Um agente em segundo plano do Paseo, com o provider e o modelo que você escolher, lê o diff e a descrição, os comentários e as verificações do pull request; em seguida o plugin salva os apontamentos como uma revisão pendente no GitHub. Uma revisão pendente fica visível só para você até que você a envie pelo GitHub, a menos que você configure as revisões concluídas para serem publicadas como comentário ou com o veredito; um pull request que recebeu commits novos enquanto a revisão rodava fica pendente e, quando as revisões são publicadas, essa revisão pendente é substituída por uma revisão do novo head assim que os commits dele se estabilizam. Com o segundo revisor ligado, uma revisão com apontamentos é conferida com o código antes de ser salva. Rascunhos, solicitações à equipe, pull requests abertos por bots e commits que você já revisou são ignorados.

## Configuração

- GitHub CLI (`gh`) instalado na máquina que roda o daemon do Paseo e com login que dê acesso aos repositórios que você revisa.
- Claude Code instalado e com login na mesma máquina, como o comando `claude`, para os resumos. Sem ele, as linhas mostram só os títulos.
- Paseo 0.17.5 ou posterior. Testado no macOS.
- Configurações: Escopo da busca (qualificadores de busca do GitHub, como `org:my-org`), Escopo de revisão (mais qualificadores só para as solicitações de revisão, como `-label:wip`), Conta do GitHub (o login do `gh` a usar na leitura), Revisão automática ligada ou desligada, o provider e o modelo do Revisor, Revisões por dia, Espera após o último commit, Skills para o revisor carregar, o que a Revisão concluída vira (Minha revisão pendente, Publicar como comentário ou Publicar com o veredito), o Segundo revisor, Minhas instruções ao revisor e os Nomes de gravidade, os nomes das quatro gravidades. A revisão automática vem desligada por padrão, e as revisões concluídas ficam pendentes por padrão.

## Dados e permissões

- O GitHub é lido e escrito com o seu login do `gh`. As únicas escritas são as da revisão automática: a revisão pendente dela e, quando você configura, a publicação dessa revisão como comentário, aprovação ou pedido de mudanças em seu nome.
- Os resumos enviam o repositório, o título, o tamanho, os caminhos dos arquivos alterados e a descrição de cada pull request à Anthropic por meio do Claude Code, com a sua conta do Claude, sem ferramentas, sem nenhuma das suas configurações, skills ou servidores MCP do Claude Code e sem sessão salva. Eles são cobrados nessa conta.
- Uma revisão automática roda como um agente do Claude em segundo plano, com o modelo que você escolheu, em uma pasta que contém o diff, a descrição, os comentários, as verificações e uma cópia de cada skill que você listou. Esse conteúdo vai para a Anthropic. O agente começa só com Read, Grep e Glob, que recusam qualquer caminho fora dessa pasta, sem nenhum servidor MCP além da ferramenta de resposta do plugin, sem nenhum dos seus arquivos de configuração, hooks ou plugins do Claude Code e no modo Always Ask; assim, ele pode ler essa pasta e nada mais, e qualquer outro pedido de permissão é recusado. Uma execução para após 30 minutos. Ela é cobrada na sua conta do Claude. A revisão automática recusa outros providers, já que as ferramentas deles não podem ser restritas à pasta antes de rodar.
- As listas, os resumos e o estado da revisão automática ficam salvos na máquina do daemon, em `plugin-data/review-inbox/` dentro da pasta Paseo do daemon (`~/.paseo` por padrão). A pasta de cada execução é removida quando a revisão termina.
- Os resumos e as revisões seguem a configuração de idioma do Claude Code e, depois, a localidade da máquina.

## Idiomas

O painel, a mesa, os selos e as configurações seguem o idioma do aplicativo: English, 한국어, 日本語, 简体中文, 繁體中文, Español, Português (Brasil), Deutsch e Français.

## Limitações

- Buscas salvas e notificações do GitHub ainda não são mostradas.
- As listas têm no máximo 10 minutos, a menos que você atualize.
- A revisão automática inicia uma revisão de cada vez.
