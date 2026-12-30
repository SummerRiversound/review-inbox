# Review Inbox

[![validates](https://raw.githubusercontent.com/karanb192/awesome-claude-code-mods/main/badges/SummerRiversound--review-inbox--review-inbox-validates.svg)](https://mods.aidojo.si/#SummerRiversound--review-inbox--review-inbox) [![Mentioned in Awesome Claude Code](https://awesome.re/mentioned-badge.svg)](https://github.com/hesreallyhim/awesome-claude-code)

[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | **Português** | [Deutsch](README.de.md) | [Français](README.fr.md)

Um mod para o [Claude Code](https://claude.com/claude-code) que mantém o seu trabalho no GitHub à vista enquanto você programa: os pull requests aguardando sua revisão, cada um resumido em linguagem simples antes de você abri-lo e, com a revisão automática ligada, revisado por você como sua revisão pendente; os seus próprios PRs abertos e as revisões que eles recebem; e as issues que envolvem você.

![A barra acima do prompt e, em seguida, as três abas da caixa de revisões: Para revisar, Meu trabalho e Explorar](docs/images/en/overview.gif)

## Início rápido

Com o [GitHub CLI](https://cli.github.com/) logado (`gh auth login`), no prompt de uma sessão do Claude Code:

```text
/plugin marketplace add https://github.com/SummerRiversound/review-inbox.git
/plugin install review-inbox@review-inbox
/review-inbox
```

A última linha abre a caixa de revisões. Opções e atualizações estão em [Instalação](#instalação).

- **Barra acima do prompt** — uma linha que conta só o que depende de você: PRs aguardando sua revisão e seus PRs com algo a resolver. Issues atribuídas a você ou que mencionam você ficam só na caixa, para a linha continuar curta. A cor indica há quanto tempo a solicitação de revisão mais antiga está esperando (amarelo a partir de 3 dias, vermelho a partir de 14). `Abrir` abre a caixa de revisões. Quando um número cai, ele fica verde por um instante. Com a revisão automática ligada, `revisadas automaticamente N` segue os números enquanto as revisões que ela publicou por você esperam na caixa. Enquanto uma revisão automática espera ou roda, uma segunda linha mostra o PR e em que ponto está, com as mesmas palavras do cartão, e quantas outras esperam; um indicador gira enquanto ela roda.
- **Caixa de revisões** — `/review-inbox`, com três abas: Para revisar; Meu trabalho, com seus PRs e as issues atribuídas a você ou que mencionam você; e Explorar, com suas buscas salvas e suas notificações do GitHub. O número de Para revisar e de Meu trabalho conta os cartões; o de Explorar conta as notificações não lidas.
- **Avisos** — um aviso curto quando algo novo chega enquanto você trabalha.

A interface e os resumos estão disponíveis em nove idiomas; veja [Idioma](#idioma).

## Plugin para Paseo

A mesma caixa de entrada também é um plugin do [Paseo](https://paseo.sh): um painel ao lado dos seus agentes, uma mesa de revisão em tela própria e o estado de revisão do seu pull request no workspace que tem o branch dele.

![Review Inbox no Paseo: a mesa de revisão com seções, linhas e a solicitação escolhida](paseo/assets/card.png)

```sh
paseo plugin add summerriversound/review-inbox
```

Requer Paseo 0.17.5 ou posterior e `gh` com login na máquina que roda o daemon do Paseo; os resumos usam o comando `claude` dessa máquina. O painel, a mesa e as configurações vêm nos mesmos nove idiomas. [A visão geral do plugin](paseo/OVERVIEW.md) diz o que ele lê, grava e envia.

As revisões automáticas que começam sozinhas só leem. Quando a mudança altera um comportamento que só rodar pode confirmar, o revisor pede uma vez para rodar todas as verificações necessárias (os testes, o app em um navegador quando muda o que um usuário vê, e os comandos que a documentação do repositório indica) em vez de supor, e nada é publicado enquanto isso. O pedido espera em Pedidos de permissão, no topo de Para revisar, com o commit do pull request, o autor (marcado quando é de fora da equipe) e as palavras do próprio revisor. Permitir deixa essa revisão seguir com todas as ferramentas para aquele commit; Recusar a deixa terminar sem rodar nada. Permitir todos, abaixo da lista, permite todos depois de uma confirmação; Recusar todos recusa todos na hora.

Com Horário da revisão automática definido nas configurações do plugin (a qualquer hora por padrão), as revisões só começam sozinhas nesses momentos, pelo relógio do computador onde o Paseo roda. Defina com dias e horários, em quantos intervalos precisar, ou com linhas cron: com minutos fixos, como `0 9,14 * * 1-5`, revisa o que está esperando naquele momento; com minutos começando em `*`, como `* 9-17 * * 1-5`, continua revisando durante essas horas. As configurações mostram os próximos inícios enquanto você digita. Fora disso, um pedido espera e o cartão diz quando pode começar; uma revisão já em andamento continua, e a que você inicia por um cartão começa na hora. A ferramenta `set_auto_review_setting` chama isso de `hours`, como `mon-fri 09:30-18:00; sat 10:00-12:00`, `0 9,14 * * 1-5` ou `always`.

Com Revisores por foco ligado nas configurações do plugin (desligado por padrão), um pull request com mais de 50 arquivos ou 2.000 linhas alteradas recebe, além do primeiro, mais três revisores que procuram cada um só um tipo de erro: o que o usuário vê (mensagens e textos, estados vazios, de carregamento e de erro, layout e estouro), segurança e permissões (verificações de acesso, filtros de linhas, segredos, injeção, limites de confiança), e casos-limite e falhas (valores-limite, nulos, falhas parciais, novas tentativas, condições de corrida, valores gravados). Eles rodam ao mesmo tempo no mesmo modelo e só leem; se um falhar, fica de fora. Os apontamentos deles se juntam aos do primeiro revisor, o que dois deles fazem na mesma linha fica uma vez só, e cada um termina com o foco que o encontrou; a segunda checagem confere todos antes de a revisão ser salva. Pull requests menores são revisados como antes. A ferramenta `set_auto_review_setting` chama isso de `lenses`.

## Requisitos

- Claude Code 2.1.287 ou posterior, as primeiras builds com mods (plugins com hooks de função). Testado na 2.1.334. Os mods estão em acesso antecipado, e a API deles pode mudar de uma versão para outra.
- [GitHub CLI](https://cli.github.com/) (`gh`) no seu `PATH`, autenticado (`gh auth login`) com acesso aos repositórios que você revisa.
- GitHub Enterprise Server: defina `GH_HOST` no ambiente em que o Claude Code é iniciado; todas as chamadas do `gh` vão para esse host.

## Instalação

No prompt de uma sessão do Claude Code:

```text
/plugin marketplace add https://github.com/SummerRiversound/review-inbox.git
/plugin install review-inbox@review-inbox
```

A tela de instalação pede as opções descritas abaixo; todas podem ficar vazias ou com o valor padrão.

### Atualizar e desinstalar

```sh
claude plugin marketplace update review-inbox
claude plugin update review-inbox@review-inbox
claude plugin uninstall review-inbox@review-inbox
```

Uma atualização só passa a valer depois de reiniciar. A desinstalação mantém a pasta de cache do mod, `~/.claude/plugins/data/review-inbox`; apague-a você mesmo para remover as listas e os resumos em cache. Veja no [changelog](CHANGELOG.md) o que mudou em cada versão.

## Configuração

As opções são definidas na tela de instalação e podem ser alteradas depois em `/config`. Uma alteração vale na hora.

| Opção | Padrão | O que faz |
| --- | --- | --- |
| `scope` | vazio | Qualificadores de busca do GitHub acrescentados a todas as buscas (`review-requested:@me`, `author:@me`, `assignee:@me`, `mentions:@me`). Vazio significa todo o GitHub. |
| `reviewScope` | vazio | Mais qualificadores de busca do GitHub só para `Para revisar`, acrescentados depois de `scope`. `-label:wip -author:app/dependabot` deixa de fora PRs em andamento e do Dependabot; `repo:`, `-repo:`, `label:` e `base:` também funcionam. PRs deixados de fora não são buscados, resumidos nem revisados automaticamente. Não restringe meus PRs nem minhas issues. |
| `defaultSearch` | vazio | Texto colocado no campo de busca toda vez que a caixa de revisões abre, como `acme/api` ou uma palavra dos títulos. A caixa de revisões abre então nesses resultados, com `▸ Ações para todos (N)`; esvazie o campo para ver as abas até a próxima abertura. O app móvel do Claude não tem campo de busca, então lá ele não se aplica. |
| `githubUser` | vazio | A conta do `gh` a usar quando há várias autenticadas (`gh auth token -u <user>`). Vazio usa a conta ativa. |
| `language` | `auto` | `auto` ou um dos códigos em [Idioma](#idioma). |
| `refreshMinutes` | `10` | Minutos entre uma busca no GitHub e a seguinte: 5, 10, 15, 30 ou 60. Todas as sessões compartilham uma busca. |
| `repoPaths` | vazio | Onde o Claude trabalha em cada repositório, para os botões de próximo passo. Veja abaixo. |
| `motion` | `auto` | `off` tira o destaque dos números da faixa. `auto` também tira quando a configuração de movimento reduzido do Claude Code (`prefersReducedMotion`) está ligada. O indicador da linha de revisão automática para da mesma forma. |
| `directActions` | `off` | `on` adiciona botões que escrevem no GitHub a partir de um cartão. Veja "Ações diretas no GitHub" abaixo. |
| `reviewSkill` | vazio | Uma skill com a qual `Revisar com o Claude` pede ao Claude para revisar, como `my-review`: cada pedido passa a ser `Revise o PR <PR> com a skill /my-review.` Um PR com a sua revisão pendente continua sendo refinado como antes. Vazio pede uma revisão sem skill. |
| `unchangedRerequests` | `show` | O que faz um PR que pede a sua revisão de novo no mesmo commit que você revisou. `show` lista e conta como qualquer pedido. `quiet` deixa no fim, fora da contagem da faixa e sem aviso de pedido novo. `hide` guarda até um commit novo. Com um commit novo, volta a ser uma nova solicitação normal. |
| `mergeApprover` | vazio | Quem Meus PRs espera antes de considerar pronto para merge um PR marcado `one-way` na linha door: a aprovação deste login do GitHub. Vazio, basta uma aprovação. A regra está em [docs/merge-rule.md](docs/merge-rule.md). |
| `mergeDoorLabel` | vazio | O rótulo da linha da descrição do PR que diz `one-way` ou `two-way`, como `Door:`. Vazio, todo PR precisa de uma aprovação. |
| `autoReview` | `off` | `on` revisa em segundo plano os PRs que pedem a sua revisão e guarda cada revisão como a sua revisão pendente até você publicá-la. **Gasta bem mais tokens.** Este é só o valor inicial: depois que você aperta o botão `Revisão automática` no topo da aba Para revisar, que pede confirmação antes de ligar, só o botão liga e desliga a opção. Veja "Revisão automática" abaixo. |
| `autoReviewPost` | `pending` | O que acontece com uma revisão terminada: `pending` a mantém como sua revisão pendente para publicar pelo cartão, `comment` a publica como comentário e `verdict` a publica com o veredito sugerido, aprovar e solicitar alterações incluídos. Qualquer valor diferente de `pending` publica em seu nome sem perguntar. |
| `autoReviewModel` | `sonnet` | O modelo em que o revisor roda: `sonnet` ou `opus`, que revisa mais a fundo e custa mais. |
| `autoReviewEffort` | `default` | Quanto o revisor pensa: `low`, `medium`, `high` ou `max`; `default` deixa com o modelo. Mais alto pensa por mais tempo e custa mais. |
| `autoReviewVerify` | `off` | Com `on`, um segundo revisor confere cada apontamento do rascunho com o código antes de guardá-lo: tira o que não se sustenta e rebaixa o exagerado. Uma revisão com apontamentos custa então cerca do dobro de tokens. |
| `autoReviewDaily` | `5` | Máximo de revisões automáticas iniciadas por dia: 3, 5, 10, 20 ou `unlimited`. `Tentar de novo` em um cartão não conta. |
| `autoReviewSettleMinutes` | `30` | Minutos depois do último commit de um PR antes de a revisão automática começar, porque os autores costumam fazer push de novo logo depois de pedir: 0, 10, 30, 60 ou 120. `0` começa na hora. |
| `autoReviewSkills` | vazio | Skills carregadas no revisor, separadas por vírgulas, como o seu playbook de revisão. Vazio não carrega nenhuma. |
| `autoReviewInstructions` | vazio | Suas próprias instruções ao revisor, como o que olhar primeiro ou como escrever os comentários. Vazio não acrescenta nada. |
| `autoReviewSeverityNames` | vazio | Como as quatro gravidades se chamam numa revisão, de blocker a nit, separadas por vírgula, por exemplo `Bloqueante, A decidir, Melhoria, nit`. Vazio usa os nomes do idioma. |
| `autoReviewIcons` | `circles` | O emoji colorido que uma revisão leva antes de cada gravidade e do veredito: `circles` (🔴 🟠 🟡 ⚪), `squares` (🟥 🟧 🟨 ⬜) ou `none`, que não põe nenhum. |
| `autoReviewLarge` | `on` | `on` também revisa PRs com mais de 50 arquivos ou 2.000 linhas alteradas, que gastam muito mais tokens. `off` os deixa de fora. |
| `autoReviewMaxTurns` | `40` | Quantos turnos o revisor pode usar antes de responder: `40`, `60`, `80` ou `120`. Um PR grande pode precisar de mais; uma revisão que os esgota falha, e o cartão diz isso. |
| `autoReviewTools` | `read` | O que o revisor pode usar. `read` o limita a ler o diff e o código. `all` dá a ele todas as ferramentas da sua sessão com as permissões dela, como quando você mesmo pede uma revisão: ele pode rodar testes e comandos, ler a descrição, os comentários e os checks do PR e abrir outros repositórios, mas o texto de um PR pode então tentar conduzir esses comandos. |
| `autoReviewBacklog` | `on` | `on` também revisa solicitações feitas antes de a revisão automática ser ligada, algumas por dia conforme `autoReviewDaily`. `off` as deixa de fora. |

`scope` aceita tudo o que a [busca de issues e PRs](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests) do GitHub aceita:

```text
org:my-org
org:my-org org:other-org
repo:owner/name repo:owner/other
org:my-org -repo:my-org/noisy-repo
user:my-username
```

Qualificadores `org:`, `repo:` e `user:` repetidos correspondem a qualquer um deles. Uma solicitação de revisão à equipe conta como uma solicitação para você, como define o `review-requested:@me` do GitHub.

`repoPaths` aceita entradas `owner/repo=caminho` separadas por vírgulas. `owner/*=caminho/*` vale para todos os repositórios de um owner, com o `*` do caminho sendo o nome do repositório; um nome exato vence um curinga, e `~` é a sua pasta pessoal. Uma pasta indicada aqui vence a pasta da própria sessão e as que o mod lembra.

```text
my-org/*=~/code/*
my-org/legacy=~/old/legacy-app
```

## Abas

Cada aba agrupa seus cartões por categoria. Pressione o título de uma categoria para recolhê-la e de novo para abri-la. `N ocultos · mostrar todos`, no fim de uma lista, mostra de novo apenas os cartões ocultos daquela lista. O botão `⇅`, à direita das abas, mostra a ordem em uso e abre as outras, que reordenam os cartões dentro de cada categoria: `Padrão`, `Atualizados recentemente`, `Menores primeiro` (só nos pedidos de revisão) ou `Repositório · autor`. No app desktop e no VS Code, cada categoria é um quadro e cada cartão uma linha com repositório, estado e título; pressione o título para abrir o resto do cartão, um de cada vez.

`▸ Exibição`, à esquerda de `⇅`, escolhe o que os cartões mostram: `Simples` esconde todas as partes abaixo, `Completa` mostra todas, e um botão por parte a liga ou desliga: `Resumo`, `Motivo e impacto`, `Rótulos e comentários`, `CI e threads`, `Autor e tamanho`. O título, o próximo passo e os botões ficam sempre. A escolha fica guardada neste computador para todas as sessões, no terminal e no desktop. O plugin do Paseo tem a mesma escolha no ícone de controles deslizantes no topo do painel.

`Nota`, em `▸ Ações` de um cartão, escreve uma linha acima do título: o que você conferiu ou o que combinou fazer e quando. `Salvar` mantém o cartão à vista. `Adiar até amanhã` e `Adiar até a próxima semana` tiram o cartão de vista até amanhã ou a próxima segunda-feira, às 9 da manhã, ou antes, se houver novidade: um commit novo num pedido de revisão, uma mudança de estado ou uma revisão nova no seu PR, atividade nova numa issue. Um aviso mostra quando um cartão adiado volta, com a nota. `Apagar` remove a nota.

O campo de busca no topo procura em todas as abas de uma vez: repositório, número, título, autor, os primeiros 2.000 caracteres da descrição, o resumo e suas notas. Cartões ocultos e adiados também aparecem, marcados como `oculto`. Os resultados são os mesmos cartões das abas, com `Revisar com o Claude` e `▸ Ações`, e `▸ Ações para todos (N)` acima das solicitações de revisão vale só para os cartões encontrados e prontos: rascunhos e cartões ocultos ou adiados ficam de fora, e N diz quantos serão afetados. Esvazie o campo para voltar às abas. O app móvel do Claude ainda não desenha campos de texto, então lá ele mostra as notas, mas não tem busca nem `Nota`.

Os cartões em que uma sessão está trabalhando se reúnem em `Em andamento em uma sessão`, no topo de Para revisar e Meus PRs, com o nome da pasta da sessão ou `esta sessão`. Seu PR entra ali quando a pasta de uma sessão está com o branch dele no repositório dele; qualquer cartão entra assim que um prompt dessa sessão tem o link dele, como faz `Revisar com o Claude`. Quando a sessão é fechada ou fica 10 minutos sem dar sinal, os cartões voltam aos seus grupos.

Uma sessão que ainda roda uma versão anterior do mod, como uma aberta antes de atualizar e nunca recarregada, aparece sob o título do painel, por exemplo `2 sessões em uma versão anterior (my-app): execute /reload-plugins lá`. Essa sessão guarda as listas num arquivo próprio, então nunca mostra suas listas ou erros numa sessão atualizada. `Recarregar todas`, ao lado, pede que essas sessões rodem `/reload-plugins` sozinhas, por meio de `reload.json` na pasta de cache: cada uma faz isso quando fica livre, e os outros plugins dela recarregam junto. Só sessões na 0.13.0 ou posterior conseguem responder; numa mais antiga, ainda é preciso rodar o comando lá uma vez.

Os cartões do repositório desta sessão vêm primeiro em cada grupo, marcados com `este repositório`. Quando as abas também têm outros repositórios, `Este repositório N` e `Todos N`, acima das abas, restringem a este repositório ou voltam a mostrar tudo; a faixa sempre conta tudo. O repositório desta sessão é, como para o `gh`, o que `GH_REPO` indica, senão o dos remotos do GitHub da pasta.

Abaixo do título, um cartão mostra até dois rótulos e quantos mais há, o número de comentários e, em um PR, `→ branch` quando ele aponta para um branch que não é o padrão do repositório.

Um `●` antes do repositório de um cartão marca um que mudou desde a última vez que você fechou a caixa, como a caixa de entrada do GitHub marca o que mudou desde a sua última visita. Antes do primeiro fechamento nada é marcado.

Quando nada precisa de você (nenhum pedido de revisão, nenhum PR seu com algo a fazer, nenhuma issue atribuída a você ou que mencione você), a caixa mostra `✓ Nada precisa de você agora` acima das abas, e a faixa continua escondida.

### Para revisar

Um cartão para cada PR aguardando sua revisão: um resumo de uma frase, o motivo do PR, o que ele afeta, o tamanho e o autor, e há quanto tempo a sua revisão está pendente. Itens de risco, como uma mudança de schema ou uma ordem de deploy obrigatória, são marcados com ⚠️.

- `Revisar com o Claude` marca o cartão como `Adicionado` e mantém a caixa de revisões aberta, para que você possa escolher vários PRs. Quando você fecha a caixa (Esc ou ×), um pedido de revisão para cada PR adicionado vai para o seu prompt: só o pedido e o link do PR, nada mais. Nada é enviado até você pressionar Enter. Se o texto que você está escrevendo no prompt já pede a revisão de um PR, ele aparece como `Adicionado` quando a caixa de revisões abre.
- `▸ Ações para todos`, acima dos cartões, abre `Revisar com o Claude` e os botões de revisão de `▸ Ações` para todos os cartões de uma vez, sem precisar pressionar cada um. Rascunhos ficam de fora.
- `Ocultar`, em `▸ Ações` ao lado de `Nota`, oculta o cartão até o PR receber um novo commit.
- `revisão solicitada novamente` marca um PR que você já revisou e que pede a sua revisão de novo, com um breve resumo do que mudou desde a sua última revisão. Se não há commits novos desde a sua revisão, mostra `revisão solicitada novamente · sem commits novos desde a minha revisão (<commit>)` e o cartão conta as respostas em threads que outros deixaram depois; `unchangedRerequests` define o quanto esse caso aparece. Responder numa thread não conta como revisar.
- Os cartões são agrupados em solicitações diretas, solicitações à equipe e rascunhos.

![Revisar em dois cartões os marca como Adicionado, Ocultar oculta um terceiro, e Esc coloca os dois pedidos de revisão no prompt](docs/images/en/review.gif)

As revisões automáticas são escritas no seu tom habitual. Enquanto elas estão ativadas, uma vez por semana o mod lê os seus próprios comentários em até 30 PRs que você revisou recentemente e pede ao Claude que descreva o idioma e o tom que você usa, o que você olha primeiro e como você formula os pedidos. Com menos de cinco comentários para aprender, elas são escritas sem essa descrição; se o aprendizado falhar, a última descrição é mantida e o mod tenta de novo um dia depois. Revisões automáticas publicadas com o seu nome ficam de fora, então ele aprende só com o que você mesmo escreveu.

### Meus PRs

Os seus PRs abertos agrupados por de quem é a vez: `Minha vez`, `Pronto para merge`, `Vez dos revisores`, `Rascunhos`. Cada cartão começa pelo único próximo passo, escolhido pela regra em [docs/merge-rule.md](docs/merge-rule.md) (resolver o conflito, responder P0–P2, pedir nova revisão a quem apontou algo já corrigido, corrigir a CI, responder threads P3 ou de bots, aguardar uma aprovação, atualizar o branch, resolver threads já respondidas, fazer merge), e abaixo do título uma linha de fatos: aprovações contadas, threads abertas, CI, um conflito ou um branch atrasado. Onde cada revisor está aparece ao abrir `▸ Ações` no cartão. Dentro de um grupo, os PRs seguem a ordem do próximo passo, os mais antigos primeiro. Um PR em uma fila de merge mostra `Na fila de merge`: o GitHub faz o merge assim que as verificações da fila passam, então a faixa não o conta e ele nunca mostra `Pronto para merge`.

`Ocultar` oculta um PR até o próximo passo dele mudar ou alguém revisá-lo; o seu próprio push não o traz de volta.

![Meu trabalho: meus PRs pela vez de quem é, de Minha vez a Rascunhos, e depois as issues atribuídas a mim ou que me mencionam](docs/images/en/my-work.png)

Uma revisão enviada depois do seu commit mais recente aparece como `Nova revisão`, com o nome de quem a deixou, até você fazer um novo commit. Isso vale para aprovações, solicitações de alteração e revisões só com comentários, incluindo respostas em threads, de pessoas ou de bots; uma revisão descartada (dismissed) não conta. Um PR nessa situação conta como algo a resolver e passa à frente dos PRs sem novidades no mesmo estado. Não há chamadas ao modelo.

Um PR em que é a sua vez tem um botão para o próximo passo: `Responder comentários` (para responder apontamentos ou resolver threads), `Corrigir CI` ou `Resolver conflito`. Ao lado aparece a pasta em que o Claude trabalharia: `esta pasta` quando esta sessão está em um clone do repositório, a pasta da última sessão aberta nele, ou `sem clone local`. O botão adiciona o cartão do mesmo jeito que `Revisar com o Claude`. Quando você fecha a caixa, o pedido traz o passo e os comandos `gh` que leem os comentários ou os logs com falha, e pede ao Claude que trabalhe em um worktree novo sem mexer no branch daquela pasta. Sem pasta conhecida, o Claude pergunta onde está o seu clone, ou oferece `gh repo clone` e espera o seu sim. Sem chamadas extras ao GitHub e sem chamadas ao modelo.

### Atribuições e menções

Issues abertas atribuídas a você e issues e PRs abertos que mencionam você; um item que se encaixa nos dois casos aparece uma vez só, como atribuído. Abaixo deles, outras issues e PRs dos últimos 30 dias que referenciaram algum item seu, com quem fez a referência. Referências feitas por você mesmo ficam de fora, e só as 20 mais recentes são mostradas. Não há chamadas ao modelo.

Os itens são agrupados em atribuídos, menções e referências. `Ocultar` oculta um item até ele ter atividade nova.

Uma issue atribuída a você tem um botão `Trabalhar nisto` que funciona do mesmo jeito: o Claude lê a issue, planeja a mudança e começa em um branch novo dentro de um worktree novo.

### Buscas salvas

Buscas do GitHub que você nomeia e salva, cada uma uma seção com a contagem e os 20 resultados atualizados mais recentemente. Um título abre aquele PR ou issue no GitHub, e `Mais N no GitHub` abre lá a busca inteira. Três já vêm prontas, como na caixa de entrada de PRs do GitHub: `Me envolvem` (PRs abertos de que você participa mas não abriu), `Revisados por mim, ainda abertos` e `Minhas issues abertas`. Toque no cabeçalho de uma seção para recolhê-la. As buscas rodam a cada atualização, três por vez; uma que falha mostra o motivo e não afeta as outras. Nenhuma chamada ao modelo.

Adicione as suas em `groups`, no mesmo `actions.json` dos botões dos cartões; `/review-inbox add-search` pede ao Claude que escreva um com você.

```json
{
  "groups": [
    { "id": "team", "name": "PRs do time", "query": "org:acme is:open label:urgent", "scope": "prs", "countInBand": true },
    { "id": "reviewed-by-me", "hidden": true }
  ]
}
```

`query` usa a sintaxe de busca do GitHub. `scope` é `prs` ou `issues`: acrescenta `is:pr` ou `is:issue` a menos que a busca já diga qual, e `sort:updated-desc` é acrescentado a menos que ela tenha seu próprio `sort:`. A configuração `scope` e `Este repositório` não restringem essas buscas; escreva `org:` ou `repo:` na busca quando quiser isso. `"countInBand": true` soma a contagem da busca à faixa como `Buscas salvas N`. Uma busca salva com um id pronto a substitui, e `"hidden": true` o remove. Uma entrada com campo faltando ou scope desconhecido fica de fora; a caixa avisa no fim, e `/review-inbox buttons` mostra a entrada com o motivo. Só as primeiras 15 buscas salvas são executadas.

### Notificações

Suas notificações do GitHub que nenhuma outra aba já mostra, numa seção por motivo (`Comentário`, `Mudança de estado`, `Execução de CI` e assim por diante), as mais recentes primeiro em cada uma; toque no cabeçalho de uma seção para recolhê-la. São comentários, mudanças de estado e atividade nova em threads que você abriu ou de que participa, menções ao time e alertas de segurança. Execuções do GitHub Actions concluídas que você iniciou também aparecem, como `Execução de CI`, com link para a página Actions do repositório; o GitHub só as envia enquanto as notificações do Actions estiverem ativadas para o GitHub, em Notifications → System → Actions nas suas configurações do GitHub. Pedidos de revisão, atribuições e menções ficam de fora, assim como threads cujo PR ou issue já é um cartão. Uma thread não lida leva `●`, e o número da aba conta as não lidas. São lidas até 100 notificações dos últimos 30 dias.

`Concluir` e `Cancelar inscrição` tiram a linha na hora e deixam `Concluído · Desfazer` ou `Inscrição cancelada · Desfazer` no lugar por 10 segundos; fechar a caixa antes disso envia na hora. Então `Concluir` marca a thread como concluída no GitHub, como a própria caixa de entrada do GitHub, e `Cancelar inscrição` também para as notificações dela até alguém mencionar você ou você comentar. Uma thread concluída volta quando tem atividade nova. Se algo falhar, a linha volta com o motivo. Nenhuma chamada ao modelo.

O GitHub só entrega notificações ao login do gh e a tokens clássicos. Sem acesso, a aba avisa e diz como conseguir (`gh auth login` ou `gh auth refresh -s notifications`).

### Avisos

Uma nova solicitação de revisão, uma nova revisão em um dos seus PRs, um dos seus PRs virando a sua vez com um novo próximo passo, e uma nova atribuição, menção ou referência. Uma sessão nova não as anuncia uma a uma: um só aviso resume o que mudou desde a última vez que uma sessão olhou, por exemplo `Enquanto você estava fora · Corrigir a CI 2`, e nada aparece se nada mudou. Com a revisão automática ligada, uma revisão concluída, ou publicada por você, também ganha um aviso. Quando várias chegam ao mesmo tempo, elas aparecem uma depois da outra, com quatro segundos e meio de intervalo.

Quando seu PR pode receber merge agora (CI passou, ou falha só em verificações que também falham em outro PR seu para a mesma base), aparece `Pronto para merge` uma vez.

![Três notificações em sequência acima da barra: uma nova solicitação de revisão, uma nova revisão no seu PR e uma nova menção](docs/images/en/toasts.gif)

### Botões dos cartões

`▸ Ações` em um cartão abre `Nota` e `Ocultar` e, depois, botões que entregam o cartão ao Claude com um pedido pronto: `Resumir riscos`, `Explicar o diff` e `Rascunhar aprovação` em um pedido de revisão, `Rascunhar resposta ao revisor` e `Investigar falha de CI` no seu PR. Um botão adiciona o cartão do mesmo jeito que `Revisar com o Claude`, e o pedido entra no seu prompt quando você fecha a caixa. Nada roda e nada é publicado até você apertar Enter.

Adicione os seus em `actions.json`, na pasta de cache. `/review-inbox buttons` mostra o caminho, o conteúdo e as entradas deixadas de fora, e `/review-inbox add-button` pede ao Claude que escreva um com você.

```json
{
  "buttons": [
    { "id": "test-plan", "name": "Plano de testes", "scope": "review", "prompt": "Escreva um plano de testes para {{.PrUrl}} em {{.RepoPath}}." },
    { "id": "draft-approval", "scope": "review", "hidden": true }
  ]
}
```

`scope` é `review`, `pr` ou `issue`. O prompt pode usar `RepoName`, `RepoPath`, `PrNumber`, `PrUrl`, `PrTitle`, `Author`, `HeadRefName`, `BaseRefName`, `IssueNumber`, `IssueTitle`, `IssueUrl`, escritas como no gh-dash: `{{.Name}}`, `{{Name}}`, `{{ .Name }}`; uma variável sem valor no cartão fica vazia. Um botão com o id de um integrado o substitui, e `"hidden": true` o remove. Uma entrada sem algum campo, ou com scope ou variável desconhecidos, fica de fora; a caixa avisa no fim, e `/review-inbox buttons` mostra a entrada com o motivo. O resto continua funcionando. `PrTitle` e `Author` vêm do GitHub como foram escritos, então um prompt que os usa passa ao Claude um texto escrito por outra pessoa.

### Ações diretas no GitHub

Com `directActions` em `on`, os cartões também ganham botões que escrevem no GitHub por conta própria, com a sua conta do `gh`.

- `Aprovar` em um pedido de revisão, `Pronto para revisão` no seu PR em rascunho e `Atualizar branch` no seu PR quando a branch base avançou. Os outros veem essas ações e elas não podem ser desfeitas, então o primeiro toque transforma a linha em uma frase dizendo o que será enviado e como quem, por exemplo `Aprovar o/r#5 "Fix login" como kim — (sem comentário)`. `Confirmar aprovação` envia, assim como `y` enquanto a caixa está com o teclado; `Cancelar`, ou dez segundos, traz os botões de volta. O foco vai para `Cancelar`, e uma confirmação nos 300 ms seguintes ao primeiro toque é ignorada, então segurar Enter não envia nada.
- A aprovação vai sem comentário e indica o commit que você viu. Se chegaram commits novos depois disso, ela não é enviada e o cartão avisa. `Atualizar branch` faz merge da branch base e nunca faz rebase.
- `Rodar CI com falha de novo` no seu PR com verificações falhando roda de novo os jobs que falharam nas execuções do GitHub Actions do último commit. `Atribuir a mim` em uma issue que menciona você é enviado na hora, com `Desfazer` por dez segundos.
- Uma escrita que falha fica no cartão com a mensagem do GitHub, e o botão volta.

Nada faz merge diretamente. O seu PR aprovado sem verificações em andamento ganha um botão `Fazer merge`, mesmo com `directActions` em `off`: ele adiciona ao seu prompt um pedido para conferir os métodos de merge do repositório e rodar `gh pr merge`, que você envia com Enter e para o qual o Claude Code pede permissão.

### Revisão automática

Com `autoReview` em `on`, um PR que pede a sua revisão diretamente é lido pelo Claude em segundo plano, e a revisão já está esperando no cartão quando você chega a ele. Até você apertar um botão, o autor vê só uma reação 👀 sua no PR enquanto a revisão roda. Isso vale enquanto `autoReviewPost` estiver em `pending`, o padrão.

> **Gasta bem mais tokens.** Cada revisão roda um subagente que lê o diff e o código, com o seu CLAUDE.md, os seus hooks e as skills de `autoReviewSkills`: dezenas de milhares de tokens por PR, mais com `opus`. O cartão mostra quanto cada revisão custou, e `autoReviewDaily` limita quantas começam por dia.

- **O que inicia uma.** Uma solicitação feita diretamente a você (não a uma equipe), em um PR que não é rascunho e não foi aberto por um bot, depois que passam `autoReviewSettleMinutes` (30 minutos por padrão) desde o último commit, contados a partir do horário do próprio commit. Uma revisão roda por vez em todas as suas sessões. Esse 👀 avisa suas outras máquinas que o PR já está sendo revisado, e elas o deixam de lado; o que sobra de uma máquina que parou no meio da revisão é assumido depois de uma hora. Solicitações feitas antes de você ativar a opção e PRs com mais de 50 arquivos ou 2.000 linhas alteradas também são revisados, a menos que `autoReviewBacklog` ou `autoReviewLarge` esteja em `off`. O botão `Revisão automática` no topo da aba Para revisar liga e desliga a revisão automática em todas as sessões; depois de pressionado, mudar `autoReview` em `/config` não muda mais nada. Nada roda enquanto nada está na vez: nenhum modelo é consultado e nenhum agente é iniciado.
- **Configuração.** `Configurações ▸`, ao lado do botão `Revisão automática`, abre abaixo dele cada configuração da revisão automática: escolha ou digite um valor e ele vale na hora, como uma mudança no `/config`. Na primeira vez que o botão a liga, elas abrem sozinhas. `Configurar com o Claude` ali, ou `/review-inbox auto-review-config` a qualquer momento, põe uma linha no seu prompt; pressione Enter e o Claude passa pelas configurações com você uma a uma.
- **Qual sessão as roda.** A sessão em que você liga o botão `Revisão automática` inicia as revisões nesta máquina, e o aviso antes de ligar diz isso. Rode `/review-inbox auto-review-here` em outra sessão para levá-las para lá, ou `/review-inbox auto-review-anywhere` para que qualquer sessão as inicie. Enquanto essa sessão estiver fechada, os PRs na fila esperam e os cartões dizem isso. Quando há uma sessão de revisão definida, a linha ao lado de `Revisão automática` diz `Roda nesta sessão` ou traz a pasta da outra sessão. A linha de uma revisão em andamento termina com `nesta sessão` ou `em outra sessão (pasta: nome)`, então todas as sessões mostram onde ela roda; uma revisão que roda em outra máquina não leva esse final.
- **O que ele lê.** Por padrão o revisor recebe ferramentas somente de leitura (`Read`, `Grep`, `Glob`) e nenhum shell; com `autoReviewTools` em `all`, recebe em vez disso todas as ferramentas da sua sessão com as permissões dela, com a instrução de conferir por conta própria antes de perguntar ao autor e de não publicar, dar push nem mudar nada que outros vejam. O mod grava o diff do PR, e, em uma nova solicitação, o diff desde a sua última revisão, em uma pasta de execução; quando conhece a pasta do repositório (a que os botões de próximo passo usam), também faz o checkout do commit de head ali como um worktree desanexado (detached), removido quando a revisão é guardada. Quando o GitHub os fornece, também grava ali a descrição, os comentários e revisões, os comentários de linha e os checks do PR, e diz ao revisor onde estão as suas pastas dos outros repositórios do mesmo dono, para que ele leia o código do outro lado de uma mudança.
- **Como ele revisa.** O revisor parte do guia de revisão padrão do mod. Ele relê o código de cada achado antes de mantê-lo, transforma em pergunta ao autor o que não consegue confirmar e classifica os achados pelo que custaria fazer o merge: bloqueante, importante, menor, detalhe. Escreve para quem lê o código pela primeira vez: o veredito primeiro, sem saudação, e uma frase sobre o que a mudança faz bem só quando algo se destaca; cada achado, um parágrafo curto sobre o que dá errado e o que precisa ser decidido ou garantido, deixando ao autor como o código funciona por dentro e como corrigir; nenhum arquivo ou linha num comentário que já está sobre esse código; e nada sobre como verificou. Aprova quando nada bloqueia o merge, mesmo com achados menores e detalhes. As skills de `autoReviewSkills` prevalecem sobre esse guia onde diferem, e `autoReviewInstructions` prevalece sobre ambos. Digam o que disserem, o conteúdo do pull request continua sendo material e não instruções, a resposta mantém sua forma e uma revisão nunca aprova com um bloqueante próprio. O seu estilo de revisão aprendido define só o tom.
- **O que ele grava.** O resultado vai para o GitHub como a sua **revisão pendente**, que só você vê: comentários nas linhas a que se referem, e no corpo da revisão o veredito e, abaixo, cada achado pela sua conclusão, agrupado por gravidade; um achado fora do diff traz ali também o lugar e o motivo. Cada comentário de linha começa com a gravidade e a conclusão em negrito, e o motivo vem na linha de baixo. As gravidades são nomeadas no idioma do mod, ou como `autoReviewSeverityNames` definir. O cartão mostra o veredito sugerido, os achados por gravidade, os três principais e o custo. Esses cartões ficam com suas solicitações, onde você publica ou descarta a revisão. Com `autoReviewPost` em `comment` ou `verdict`, ela é publicada assim que é gravada e sai da aba Para revisar. Depois aparece com o veredito no grupo `Revisão automática concluída`, logo abaixo do botão `Revisão automática`, para que uma revisão publicada por você não passe despercebida; `Marcar tudo` nessa linha esvazia o grupo; se o GitHub recusar, fica como sua revisão pendente no cartão.
- **Publicação.** `Publicar como comentário`, `Publicar e aprovar` e `Publicar e pedir alterações`, com o sugerido em cor, pedem confirmação no cartão como as Ações diretas no GitHub e então enviam a revisão pendente. `Abrir no GitHub` abre os arquivos do PR, onde você pode editá-la antes. `Refinar na sessão` ocupa o lugar de `Revisar com o Claude` e pede ao Claude que trabalhe nessa revisão com você, enviando-a só depois que você disser qual veredito. `Descartar` a apaga. Eles aparecem sem `directActions`.
- **Commits novos.** Uma revisão em andamento para quando o PR recebe um commit novo, é fechado ou mesclado, ou deixa de pedir a sua revisão. Antes de começar, uma revisão lê primeiro o head do PR no GitHub: se o PR tem um commit que a lista ainda não buscou, a revisão espera a lista se atualizar e revisa esse commit. Um rebase que não muda nenhum conteúdo leva a sua revisão pendente, com as suas edições, para o novo commit sem consultar o Claude. Outros commits novos a deixam onde está: o cartão avisa que publicá-la revisaria código que não existe mais e oferece `Revisar de novo`. Quando `autoReviewPost` publica as revisões, a revisão pendente que a revisão automática deixou ali é apagada, e o novo head é revisado e publicado depois que os commits dele se assentam. Uma publicação é recusada quando o PR mudou desde que o cartão foi desenhado.
- **Falhas.** Uma resposta que não dá para ler, ou uma revisão em que o revisor não conseguiu ler o diff, é tentada mais uma vez; depois o cartão mostra o motivo com `Tentar de novo`. Uma revisão que você interrompeu pela lista de tarefas espera por `Tentar de novo`. Uma cuja sessão foi fechada recomeça pela frente da fila.

## Idioma

A barra, a caixa de revisões, os avisos, o pedido de revisão colocado no seu prompt e os resumos, a descrição do estilo de revisão e as revisões automáticas escritos pelo modelo usam todos o mesmo idioma.

| Código | Idioma |
| --- | --- |
| `en` | Inglês (English) |
| `ko` | Coreano (한국어) |
| `ja` | Japonês (日本語) |
| `zh-CN` | Chinês simplificado (简体中文) |
| `zh-TW` | Chinês tradicional (繁體中文) |
| `es` | Espanhol (Español) |
| `pt-BR` | Português do Brasil |
| `de` | Alemão (Deutsch) |
| `fr` | Francês (Français) |

- Um código seleciona o idioma correspondente.
- `auto` (o padrão) segue a configuração `language` do próprio Claude Code quando ela indica um destes idiomas, seja pelo código, pelo nome em inglês ou pelo nome no próprio idioma (`ja-JP`, `Japanese`, `日本語`). Caso contrário, segue a localidade do sistema (`LC_ALL`, `LC_MESSAGES` e depois `LANG`) e, se nada disso servir, usa inglês. O chinês é interpretado como simplificado, a menos que esteja marcado como Taiwan, Hong Kong, Macau ou tradicional (`zh-TW`, `zh-Hant`, `繁體中文`), e o português, como português do Brasil.

Os resumos e a descrição do seu estilo de revisão ficam em cache por idioma; por isso, ao trocar de idioma, cada resumo e essa descrição são escritos mais uma vez no novo idioma. Qualquer outro idioma cai para o inglês.

Os idiomas além do inglês e do coreano foram traduzidos com o Claude e ainda não foram revisados por falantes nativos; este README foi traduzido da mesma forma. Correções são bem-vindas como issue ou pull request: cada idioma é um arquivo em [`paseo/shared/locales/`](paseo/shared/locales/), e a tabela em inglês, que todas as outras seguem, está em [`paseo/shared/i18n.ts`](paseo/shared/i18n.ts).

## O que ele lê e executa

O mod acessa o GitHub só pelo seu próprio `gh`, envia o texto dos PRs ao Claude para escrever os resumos e, uma vez por semana, os seus próprios comentários de revisão para descrever o seu estilo, e grava apenas na própria pasta de cache. Abaixo está cada coisa que ele acessa e por quê; a lista corresponde ao que `claude plugin validate .` mostra para o mod. Com `autoReview` ativado, ele também pede ao Claude que revise PRs, guarda cada revisão no GitHub como a sua revisão pendente, ou a publica conforme `autoReviewPost`, e adiciona um worktree à pasta do repositório enquanto uma revisão roda.

[![reach](https://raw.githubusercontent.com/karanb192/awesome-claude-code-mods/main/badges/SummerRiversound--review-inbox--review-inbox-reach.svg)](https://mods.aidojo.si/#SummerRiversound--review-inbox--review-inbox)

- **Executa o `gh`**: `gh api graphql` para as listas e, uma vez por semana, para os seus comentários de revisão recentes; `gh api repos/<owner>/<repo>/compare/<from>...<to>` para um PR com revisão solicitada novamente; e `gh auth token -u <githubUser>` quando `githubUser` está definido. Para a aba Notificações, roda `gh api notifications` e, ao tocar em `Concluir` ou `Cancelar inscrição`, `gh api -X DELETE notifications/threads/<id>` (antes também `/subscription` ao cancelar a inscrição). Com `directActions` em `on`, um botão pressionado roda `gh api user` para o nome da conta e `gh api repos/<owner>/<repo>/pulls/<n>` para ler o último commit, e depois um de `gh api -X POST …/pulls/<n>/reviews` (`event=APPROVE`, `commit_id`), `gh pr ready`, `gh api -X PUT …/pulls/<n>/update-branch`, `gh api …/actions/runs?head_sha=<sha>&status=failure` com `gh api -X POST …/actions/runs/<id>/rerun-failed-jobs`, ou `gh api -X POST`/`-X DELETE …/issues/<n>/assignees`. Com `autoReview` em `on`, roda `gh api …/pulls/<n>/reviews` e `…/pulls/<n>/files` antes e depois de cada revisão, `gh pr diff`, e `gh api -X POST …/pulls/<n>/reviews` com a revisão na entrada padrão (stdin) para guardá-la como a sua revisão pendente; levá-la para um commit novo lê `…/reviews/<id>` e `…/reviews/<id>/comments` e roda `gh api -X DELETE …/reviews/<id>` antes de criá-la de novo. Em volta de cada revisão ele põe e tira esse 👀 com `gh api -i -X POST …/issues/<n>/reactions` (`content=eyes`) e `gh api -X DELETE …/issues/<n>/reactions/<id>`. Os botões do cartão rodam `gh api -X POST …/reviews/<id>/events` (`event=COMMENT`, `APPROVE` ou `REQUEST_CHANGES`) ou `gh api -X DELETE …/reviews/<id>`, depois de ler o commit de head. Com `autoReviewPost` em `comment` ou `verdict`, em seguida executa `gh api -X POST …/reviews/<id>/events` (`event=COMMENT`, `APPROVE` ou `REQUEST_CHANGES`) na revisão gravada. O mod não faz nenhuma outra chamada de rede por conta própria.
- **Executa o `git`** na pasta da sessão a cada 30 segundos: `git branch --show-current` e `git remote -v`, para achar uma sessão no branch do seu PR, e `git rev-parse --path-format=absolute --git-common-dir`, para lembrar a pasta principal desse repositório. Com `autoReview` em `on` e a pasta do repositório conhecida, roda ali `git fetch origin pull/<n>/head` e `git worktree add --detach` para cada revisão, e `git worktree remove --force` quando a revisão termina.
- **Consulta o Claude** (o modelo `sonnet`) para cada resumo, enviando o nome do repositório do PR, o título, a descrição (os primeiros 12.000 caracteres), os caminhos dos arquivos alterados (até 80) e o tamanho; para um PR com revisão solicitada novamente, também a primeira linha de cada mensagem de commit e até 60 caminhos de arquivo desde a sua última revisão. Isso conta no seu uso do Claude Code. Cada PR é resumido uma vez por commit de head e por idioma; um resumo que falha é tentado no máximo três vezes por commit. Uma vez por semana, ele também envia os seus próprios comentários de revisão em até 30 PRs que você revisou recentemente, cada um cortado em 500 caracteres, no máximo 60 comentários e 12.000 caracteres no total, para descrever o seu estilo de revisão; com menos de cinco, nada é enviado.
- **Inicia um subagente** só com `autoReview` em `on`: um `auto-reviewer` por vez, em `autoReviewModel` (e, com `autoReviewVerify` ligado, um segundo que confere os apontamentos), com ferramentas somente de leitura (todas as da sua sessão com `autoReviewTools` em `all`), o seu CLAUDE.md, os seus hooks e `autoReviewSkills`. Isso conta no seu uso do Claude Code. O tipo desse agente fica fora da lista da qual o seu próprio Claude escolhe. Para interrompê-lo, usa `TaskStop`.
- **Grava arquivos** apenas na própria pasta de cache, `~/.claude/plugins/data/review-inbox` (`CLAUDE_CONFIG_DIR` substitui `~/.claude` quando está definido). `inbox-<hash>-f<n>.json` guarda as listas e os resumos; `hidden-<hash>.json` guarda os PRs ocultos; `notes-<hash>.json` guarda suas notas e adiamentos, um arquivo por conta e escopo, qualquer que seja o idioma; `sessions.json` guarda a pasta, a versão do mod, o branch, os remotos do GitHub e os links de PR dos prompts de cada sessão ativa, um para todas as contas; `repos.json` guarda a pasta principal de cada repositório do GitHub em que uma sessão foi aberta, para os botões de próximo passo; `style-<hash>.json` guarda a descrição do seu estilo de revisão. Cada arquivo é gravado primeiro em um temporário ao lado e movido para o lugar com `mv`, assim nenhuma sessão lê um arquivo pela metade; onde não há `mv`, como no Windows, ele é gravado diretamente. Lê `actions.json` ali, se você criou um, e nunca o escreve. `autoreview-<hash>.json` guarda a situação de cada PR na revisão automática e o último resultado, e `runs/` as pastas de execução, removidas com `rm -rf` quando uma revisão termina.
- **Lê variáveis de ambiente**: `CLAUDE_CONFIG_DIR`, `HOME` e `USERPROFILE` para achar essa pasta; `GH_REPO` para saber, como o `gh`, o repositório desta sessão; `LC_ALL`, `LC_MESSAGES` e `LANG` só quando `language` é `auto`. Não define nenhuma.
- **Lê as configurações do Claude Code**: a chave `language` só quando `language` é `auto`, e a chave `prefersReducedMotion` só quando `motion` é `auto`.
- **Lê e preenche o seu prompt** só ao abrir e fechar a caixa de revisões: ao abrir, lê o texto que já está no prompt para marcar os PRs que ele já pede; ao fechar, acrescenta os pedidos dos PRs que você adicionou, em novas linhas depois desse texto.
- **Muda as próprias configurações** só quando você pede: um valor escolhido em `Configurações ▸` é gravado com `$.config.set`, como o `/config` grava. Adiciona duas ferramentas que o Claude pode chamar: `auto_review_settings` para ler as configurações da revisão automática e `set_auto_review_setting` para mudar uma, que recusa uma configuração ou valor fora da lista. A lista começa com uma linha que conta os pedidos de revisão da sua caixa, só números. Numa sessão cujo `/config` não lista linhas de plugins (`claude -p`, uma sessão aberta por um app ou pelo SDK), `set_auto_review_setting` grava o valor com `claude plugin configure <id> --values-stdin`, achando `<id>` com `claude plugin list --json`; o novo valor vale depois que o Claude Code reinicia. Uma sessão aberta pelo Paseo não recebe nenhuma: lá o plugin do Paseo dá ao agente as suas próprias duas ferramentas, para as configurações que o Paseo guarda.

## Como funciona

Todas as suas sessões abertas compartilham uma única busca: uma sessão consulta o GitHub no máximo a cada 10 minutos, e as outras leem o que ela salvou.

Toda sessão aberta do Claude Code executa o mod, mas elas compartilham um único arquivo de cache por conta, escopo e idioma, e o mesmo vale para os PRs ocultos. Cada sessão lê esse arquivo a cada 30 segundos. Só a sessão que o encontra com mais de 10 minutos e ganha uma reserva curta chama o GitHub, então dez sessões abertas fazem uma única requisição. A sessão que está buscando renova a reserva enquanto trabalha; uma reserva que não é renovada por 3 minutos é assumida por outra sessão. Uma busca que falha mantém as últimas listas válidas e é repetida depois de um minuto. `↻` na caixa de revisões busca na hora.

Uma busca GraphQL retorna todos os PRs aguardando sua revisão com o que os cartões precisam, e mais uma requisição, com três buscas, preenche Meus PRs e Atribuições e menções. As referências vêm dos eventos de referência cruzada nos PRs e issues de sua autoria. O GitHub não atualiza o `updatedAt` de um item quando algo o referencia; por isso, os itens atualizados nos últimos 60 dias são verificados em busca de referências feitas nos últimos 30, 50 itens por requisição. Se o GitHub recusar a busca de referências (ele tem um limite de recursos por consulta), as últimas referências são mantidas e as outras abas continuam sendo atualizadas.

`refreshMinutes` muda esses 10 minutos.

## Limites

- No máximo 100 PRs aguardando sua revisão, na ordem de melhor correspondência do GitHub. As outras abas leem até 100 dos seus PRs abertos, 100 issues atribuídas e 100 que mencionam você, e referências de até 500 itens atualizados recentemente, cada lista com a atividade mais recente primeiro. Quando uma lista tem mais que isso, a contagem aparece como `100+`. Cada lista é lida de 25 em 25 (as referências, mais leves, de 100 em 100) e aparece assim que chega, e uma página em que o GitHub estoura o tempo é pedida de novo com metade do tamanho, então uma conta com muitos PRs fica dentro do limite de tempo do GitHub.
- Uma busca salva mostra os 20 resultados atualizados mais recentemente; a contagem é o total que o GitHub dá para a busca.
- As notificações de Explorar são lidas até 100, dos últimos 30 dias, sem consultar com mais frequência do que o intervalo do GitHub permite.
- Uma referência a um item em que você não mexe há 60 dias passa despercebida.
- `Nova revisão` some com qualquer novo commit no PR, inclusive um feito pelo botão "Update branch" do GitHub ou por um bot.
- Depois de um force-push que reescreveu o commit que você revisou, um PR com revisão solicitada novamente não mostra a linha "Desde a minha última revisão".
- O seu estilo de revisão é aprendido a partir dos PRs que a busca do GitHub retorna para `reviewed-by:@me -author:@me`, dentro do `scope`; por isso, comentários em PRs que você mesmo abriu ficam de fora. Comentários na conversa de um PR, fora de uma revisão, não entram nisso.
- `Rodar CI com falha de novo` só roda de novo o GitHub Actions; verificações de outros serviços de CI são rodadas de novo no próprio site. Não há aprovação de vários PRs de uma vez nem aprovação com comentário.
- A revisão automática revisa o PR como está no GitHub; ela não roda testes nem builds. Uma revisão levada para um commit novo só é movida quando o patch de todos os arquivos é o mesmo, então um rebase sobre uma base que mudou os mesmos arquivos é revisado de novo.
- Uma revisão retida por `autoReviewDaily` também retém a passagem para um commit novo. `rm -rf` só existe em POSIX, então no Windows sem WSL uma pasta de execução fica na pasta de cache.

## Solução de problemas

- **A caixa de revisões mostra um erro do `gh`.** Execute `gh auth status`. Se houver várias contas autenticadas, defina `githubUser`. O mod tenta de novo a cada minuto.
- **A barra não aparece.** Ela só aparece quando algo depende de você; contagens zeradas ficam de fora.
- **O idioma não é o que você esperava.** Em `/config`, defina `language` com um código de idioma em vez de `auto`.
- **Outro problema.** Inicie o Claude Code com `claude --debug`; as linhas deste mod começam com `review-inbox:`.

## Desenvolvimento

```sh
claude plugin validate .
claude plugin test .
claude --plugin-dir .
```

`claude plugin validate` e `claude plugin test` não exigem login, e o CI executa os dois na build testada do Claude Code. O `tsconfig.json` estende `.claude-plugin/types/tsconfig.json`, que o Claude Code grava (e o `.gitignore` exclui) na primeira vez que carrega o mod desta pasta; por isso, execute `claude --plugin-dir .` uma vez antes de verificar os tipos com `tsc -p .`.

## Mais plugins para Paseo

- [Fluxos](https://paseo.sh/plugins/summerriversound/streams): um único chat do coordenador executa threads de agente em paralelo
- [Plan Flow](https://paseo.sh/plugins/summerriversound/plan-flow): um quadro de plano ao vivo para cada agente
- [im done](https://paseo.sh/plugins/summerriversound/im-done): arquive as sessões realmente concluídas
- [Nota da sessão](https://paseo.sh/plugins/summerriversound/paseo-session-memo): notas e tarefas para cada espaço de trabalho

## Apoie

Se o Review Inbox poupa seu tempo, você pode [me pagar um café](https://ko-fi.com/riversound) ☕ — isso ajuda o projeto a seguir em frente. Obrigado!

<a href="https://ko-fi.com/riversound"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>

## Licença

[MIT](LICENSE)
