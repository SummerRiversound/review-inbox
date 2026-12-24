# Caixa de revisões

A Caixa de revisões permite revisar pull requests do GitHub ao lado dos seus agentes no Paseo. O Claude resume cada um e, com a revisão automática ligada, revisa cada pedido por você e guarda o resultado como sua revisão pendente até você publicá-lo. Os seus próprios pull requests, pelo que cada um precisa em seguida, e as issues atribuídas a você ou que mencionam você ficam no mesmo painel.

![O painel da caixa ao lado de um agente: solicitações de revisão agrupadas por quem foi consultado, uma delas aberta com o resumo, o motivo, o impacto, os apontamentos da revisão automática e Publicar revisão](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/panel.png)

## O que ela faz

| | |
| --- | --- |
| **Resumos** | Cada solicitação de revisão recebe um resumo escrito pelo Claude, com o motivo da mudança e o impacto, com os riscos marcados. Quando a revisão é pedida de novo, ele diz o que mudou desde a sua última revisão. |
| **Meu trabalho** | Seus pull requests agrupados por de quem é a vez (sua, pronto para merge, dos revisores, rascunhos), cada um começando pelo próximo passo. Depois, as issues atribuídas a você ou que mencionam você. |
| **Passar trabalho a um agente** | Revisar com o Claude, Responder comentários, Corrigir CI, Resolver conflito e os seus próprios botões colocam um pedido no campo de mensagem de um agente; um próximo passo vai para um agente na pasta desse repositório. Nada é enviado até você enviar, exceto pelos agentes que você inicia por pull request. |
| **Agir sobre várias de uma vez** | Ações para todos faz um pedido para cada solicitação de revisão pronta. Selecionar, ou um toque longo em uma linha, escolhe as linhas que você quer, e uma seção da mesa escolhe todas as suas linhas. Copiar leva o título, o autor, o link e o resumo das linhas escolhidas para a área de transferência. Na mesa de revisão você também pode escolher Por pull request: cada um recebe o próprio agente, em um worktree novo com o pull request, e todos começam de uma vez. |
| **Revisão automática** | Desligada por padrão. Revisa as solicitações feitas diretamente a você, uma de cada vez, e salva os apontamentos como uma revisão pendente que só você vê até publicá-la. |
| **Pedidos de execução** | Quando só ler não basta para confirmar uma mudança, um revisor somente leitura pede para rodar as verificações de que precisa, em vez de adivinhar. O pedido espera em Pedidos de permissão, no topo de Para revisar, com o pull request, o commit e o autor (marcado Fora da equipe quando for o caso). Permitir continua essa revisão com todas as ferramentas para aquele commit; Recusar a continua somente leitura. |
| **Mesa de revisão** | A tela própria da caixa: seções, linhas e a linha aberta lado a lado, com um campo de busca. No celular, é a lista do painel. |
| **Seus workspaces** | Um workspace em um dos seus pull requests mostra um selo quando chegam revisões, e o agente dele ganha Responder a estas revisões. |
| **Explorar e avisos** | Buscas salvas do GitHub e as suas notificações; um aviso para cada nova solicitação, revisão ou menção; uma contagem na barra lateral. |

![A mesa de revisão: seções à esquerda, as linhas de Para revisar no meio, a solicitação aberta à direita](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/desk.png)

![Meu trabalho na mesa: meus pull requests com o próximo passo e os checks, depois as issues atribuídas a mim ou que me mencionam](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/my-work.png)

![Um workspace em um pull request com alterações pedidas: as revisões acima do campo de mensagem e Responder a estas revisões](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/workspace.png)

## Como funciona

1. A cada 10 minutos, ou quando você pressiona atualizar, o plugin lê suas listas, buscas salvas e notificações com o comando `gh` na máquina do daemon.
2. O Claude Sonnet escreve o resumo de cada solicitação de revisão por meio do comando `claude` na mesma máquina.
3. Com a revisão automática ligada, um agente em segundo plano do Paseo, no Claude ou no Codex, revisa uma solicitação depois que o último commit se estabiliza, até um limite diário. Ele lê o diff, o repositório nesse commit e o texto e as verificações do pull request, segue um guia de revisão embutido (suas skills e instruções prevalecem sobre ele) e nunca aprova enquanto um dos próprios apontamentos for bloqueante. Uma reação 👀 sua marca o pull request enquanto a revisão roda, para que suas outras máquinas o deixem de lado.
4. Os botões só preenchem o campo de mensagem de um agente. As escritas no GitHub acontecem apenas onde a tabela em Dados e permissões diz.

## Configuração

- GitHub CLI (`gh`) com login na máquina que roda o daemon do Paseo, com acesso aos repositórios que você revisa.
- Claude Code com login na mesma máquina, como o comando `claude`, para os resumos. Sem ele, as linhas mostram só os títulos.
- Paseo 0.17.5 ou posterior. Testado no macOS.

| Configuração | Padrão |
| --- | --- |
| Escopo da busca e Escopo de revisão | Vazio: qualificadores de busca do GitHub, como `org:my-org`, `-label:wip` |
| Revisão automática | Desligada; revisões por dia, horário, espera após o último commit, limite de tempo de uma revisão, modelo do revisor, skills e as suas instruções ficam abaixo dela |
| Revisores por foco | Desligados; ligados, um PR com mais de 50 arquivos ou 2.000 linhas alteradas recebe mais três revisores que procuram cada um um tipo de erro (o que o usuário vê; segurança e permissões; casos-limite e falhas), e uma segunda checagem confere todos os apontamentos |
| O que a revisão concluída vira | Minha revisão pendente; ou Publicar como comentário, ou Publicar com o veredito |
| Ferramentas de uma revisão que você inicia | Somente leitura; ou Todas as ferramentas |
| Ações diretas no GitHub | Desligado |
| Pastas dos repositórios | Automático: o projeto do Paseo cujo remoto git nomeia o repositório |
| Intervalo de atualização | A cada 10 minutos |

As configurações abrem com uma seção Verificação quando alguma configuração está segurando as revisões, como revisões paradas no limite de turnos, com um botão para alterá-la. Também sugere atualizar uma pasta de repositório antiga demais para uma revisão com todas as ferramentas pegar emprestados seus pacotes, com o comando a executar lá e um botão Pedir ao Claude que coloca o pedido no campo de mensagem de um agente para você enviar; o plugin nunca altera sua pasta por conta própria.

![As configurações: Verificação, Caixa de revisões, Revisão automática e Cartões e agentes](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/settings.png)

## Dados e permissões

| O quê | Para onde vai |
| --- | --- |
| Suas listas, buscas e notificações | Lidas do GitHub com o seu login do `gh`. |
| Escritas no GitHub | Em seu nome, e somente estas: a revisão pendente da revisão automática (e, se você configurar, a publicação dela como comentário, aprovação ou pedido de alterações); Publicar e Descartar em uma linha de revisão, cada um confirmado na linha; com Ações diretas no GitHub ligadas, Aprovar, Pronto para revisão, Atualizar branch, Rodar CI com falha de novo e Atribuir a mim; Concluir e Cancelar inscrição em uma notificação; a reação 👀 enquanto uma revisão roda. Nada faz merge diretamente. |
| Resumos | O repositório, o título, o tamanho, os caminhos dos arquivos alterados e a descrição de cada pull request vão à Anthropic por meio do Claude Code, cobrados na sua conta do Claude, sem ferramentas, configurações, skills nem servidores MCP. |
| Seu estilo de revisão | Com a revisão automática ligada, uma vez por semana até 60 dos seus próprios comentários de revisão (12.000 caracteres no total) vão à Anthropic do mesmo jeito. |
| Revisão automática | Uma pasta com o diff, o texto e os comentários do pull request, as verificações, os logs de CI com falha (últimos 64 KB, até 5 jobs) e os arquivos de regras e skills que você listou vai para o provedor do modelo do revisor, cobrada de você lá. |
| Salvo na máquina do daemon | Listas, resumos, notas, adiamentos, linhas ocultas e o estado da revisão automática, em `plugin-data/review-inbox/` na pasta do Paseo (`~/.paseo`). Os botões do seu cartão são lidos de `actions.json` lá; o plugin nunca o escreve. |
| Seus agentes | Recebem quatro ferramentas: duas leem e mudam as configurações da revisão automática como a tela de configurações faria, e duas listam os pedidos de execução e os permitem ou recusam por pull request e commit. Permitir é a sua própria confirmação, então um agente só o usa quando você pede ou por uma regra que você configurou; o plugin nunca permite sozinho. |

**Revisões somente leitura.** Uma revisão que começa sozinha é sempre somente leitura. No Claude, o agente recebe só Read, Grep e Glob dentro da pasta dele, as duas ferramentas do próprio plugin, nenhum dos seus arquivos de configuração, hooks ou plugins, e qualquer outro pedido de permissão é recusado. No Codex ela roda em um sandbox somente leitura, sem rede, sem busca na web e sem ferramentas do Paseo, embora possa ler outros arquivos e mantenha os apps do ChatGPT aos quais o seu login do Codex está conectado.

**Uma revisão que você inicia.** Executar revisão automática, Tentar de novo e Revisar de novo perguntam antes, nomeando o pull request e o commit dele. Com Todas as ferramentas escolhido, só essa revisão roda como um agente seu comum, com suas próprias ferramentas, configurações, skills e servidores MCP, então pode rodar testes e comandos, e o texto de um pull request pode tentar conduzi-los. Ela não responde a nenhum pedido de permissão, então só faz o que as suas configurações já permitem. Permitir um pedido de execução dá a essa única revisão, para aquele commit, todas as ferramentas do mesmo jeito. Antes de começar, o plugin prepara as dependências Python (uv) e Node (npm) do pull request dentro da pasta da revisão: a partir do cache do uv, ou de um clone copy-on-write do `node_modules` da sua pasta do repositório quando o lockfile é o mesmo, instalando só o que faltar.

## Idiomas

O painel, a mesa e as configurações vêm em English, 한국어, 日本語, 简体中文, 繁體中文, Español, Português (Brasil), Deutsch e Français. Os resumos e as revisões seguem a configuração Idioma.

## Limitações

- As listas têm no máximo um intervalo de atualização, a menos que você atualize.
- A revisão automática inicia uma revisão de cada vez.
- Um workspace só conta como trabalhando em um pull request pelo branch que tem em checkout.
