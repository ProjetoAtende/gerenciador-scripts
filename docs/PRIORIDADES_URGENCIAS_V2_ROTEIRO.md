# Prioridades e Urgências — versão nova (v2): roteiro de trabalho

Documento vivo para quem continuar o trabalho (pessoa ou sessão de IA). Atualizado em 06/12/2026
(Pacote C publicado). A v2 está em uso oficial desde 30/11/2026.

## Objetivo

Levar o app a todas as UPJs, em três etapas:

1. **Interface nova** a partir das maquetes do Celso (Penpot), para usuários com pouca
   familiaridade com aplicativos.
2. **Funcionalidades novas e correções**, com destaque para a localização de processos
   mais robusta (Datajud + DJEN, protótipo em `chatbot/prioridades/prototipo-validacao`).
3. **Publicação** da v2 como card próprio, mantendo a v1 como backup até a troca.

## Regras do projeto (não negociáveis)

- **Nunca trabalhar na `main`**: um push nela publica o site na hora (GitHub Actions → Pages).
  Cada entrega vai numa branch própria, criada a partir da `main` atualizada, e só entra na
  `main` por Pull Request autorizado pelo Celso ou pelo David.
- **A v1 não é alterada.** A v2 mora em `src/components/prioridades-v2/` e reaproveita
  serviços, tipos e RPCs da v1.
- **Mesmo banco para v1 e v2**: migrations da v2 são **somente aditivas** e com `GRANT`
  explícito (projetos Supabase novos não dão mais permissões automáticas a
  anon/authenticated/service_role; a produção, antiga, ainda dá).
- **Banco de testes primeiro**: toda mudança de banco é aplicada antes no projeto de testes.
  A produção só é tocada com autorização expressa do Celso.
- **Migration na produção ANTES do merge**: o site publicado chama as funções novas assim que
  o merge acontece, então o banco da produção precisa tê-las antes. Depois de mexer na
  produção, religar o CLI ao projeto de testes (`supabase link --project-ref utjkliwzwmifejqysmsy`).
- **Pacotes npm com `npx npm@10 install ...`**: o npm 11 poda dependências opcionais do
  `package-lock.json` e o deploy usa npm 10.

## Estado atual (30/12/2026)

Tudo abaixo está na `main` e publicado. Em todos os casos, as migrations foram aplicadas na
produção antes do merge.

| PR | Merge | Data | Conteúdo |
|---|---|---|---|
| #1 | `358c22c` | 24/11 | Etapas 1 e 2: interface nova, localizador Datajud + DJEN, itens A–N |
| #2 | `c310b3d` | 26/11 | Nova Anotação não se apaga ao trocar de aba; nomes e logo dos cards; permissão do card Atende Stack |
| #3 | `4cd59a6` | 26/11 | "Trocar minha senha" em Configurações (Gerenciador) |
| #4 | `b1dfe56` | 28/11 | Correções para o uso oficial (Pacote A): anotações de todos nos 120 dias com "Ver anotação"; sem rodízio na UPJ; motivo real no lugar do texto de aceite; quadro dos 120 dias na conferência; prazo de 24 h em dias com expediente (v1 também) |
| #5 | `ca3ff90` | 28/11 | Gerenciador (Pacote B): nome editado não volta mais; card da v1 obedece às permissões até para Admin |
| #6 | `c3869e5` | 06/12 | **Pacote C**: listas e contadores calculados no servidor (ver abaixo) |
| #8 | `09a7945` | 06/12 | **Estatísticas** para o Gestor (ver abaixo) |
| #9 | `8d0bf00` | 06/12 | Estatísticas: "Por categoria" e "Por atendente (%)" (pedido da Dra. Paula) |
| #10 | `31ae289` | 30/12 | **v3.0, Pacotes 1 e 2** (ver abaixo) |

Em 28/11/2026 também foram excluídas da produção as 68 anotações de teste que não eram da
UPJ IX. O backup em JSON ficou fora do repositório.

## v3.0, Pacote 1 (29/12/2026)

Branch `prioridades-v3` (Pacotes 1 e 2 juntos). Migration `20261229220000_prioridades_v3_pacote_1.sql`:
aplicada na produção em 30/12/2026, antes do merge, com backup e autorização do Celso.

- **Vara obrigatória** ao criar, ao aprovar e na devolução com correção automática (v2; a v1 não exige).
- **Formulário não se perde** (`novaAnotacaoApoio.ts`): rascunho em `sessionStorage`, por usuário e por
  aba, 12 h, apagado ao enviar ou cancelar. A resposta tardia do Datajud só completa o que está em
  aberto; não desfaz a da DJEN (`mesclarLocalizacao`).
- **Categorias `email` e `fisicos`**; quadro único em `SeletorCategoria.tsx` (5 por linha, a fonte não
  diminui). Analistas que tinham "todas" (nulo) ficaram com as 8 antigas gravadas; o Coordenador
  habilita as novas. Analista cadastrado depois, com nulo, vê todas.
- **Ninguém confere a própria anotação**: `prioridades_proximo_da_fila` pula quem está criando (vale
  também para a v1) e `prioridades_v2_conferir` recusa. O Gestor de perfil é exceção.
- **Regra especial para todos os tipos**: `tipo_prioridade` nulo.
- **Exclusão de Nova pelo Gestor** (`prioridades_v2_excluir_nova`): vira Reprovada, com `excluida_em` e
  evento `exclusao_gestor`; a UPJ não a vê em nenhuma lista e ela não conta como reprovação.
- **A UPJ só vê o que foi enviado a ela**: em conferência, devolvidas e reprovadas ficam ocultas nas
  listas, no Histórico Geral e nas anteriores do processo (vale também para a v1). Exceção: quem tem
  designação ativa de Gestor ou Conferente. Regra em `prioridades_pode_ver` e `prioridades_v2_visiveis`.
- **Tipos**: `erro-material` renomeado, com aviso novo; `tutela-urgencia` novo. **Fundo** no tamanho original, fixo.

Testes: `scripts/prioridades-v2/teste-v3-pacote-1.sql` (12 grupos), mais os SQL anteriores e o Vitest.
Rodar os SQL **um por vez**: em paralelo, a CLI do Supabase derruba a própria senha temporária.

## v3.0, Pacote 2 (30/12/2026)

Mesma branch do Pacote 1. Migrations `20261230100000` (só o status `gestor-retida`) e `20261230100100`
(o restante), **nesta ordem**, depois da do Pacote 1: aplicadas na produção em 30/12/2026, antes do
merge. A do Pacote 1 não roda de novo depois delas.

- **Mudar Categoria** (`prioridades_v2_mudar_categoria`): Coordenador ou Analista; a anotação volta a ser
  Nova, sem leitor, com a mesma `data_remessa_upj` (não zera o tempo de resposta nem conta como nova
  chegada). Evento `mudanca_categoria`. Depois disso o Gestor não pode mais excluí-la.
- **Retida** (`prioridades_v2_conferir`, decisão `reter`): 1 a 5 dias úteis, mesmo horário; exige UPJ, Vara,
  Categoria e outra anotação do processo Nova ou Em Análise (`retida_aguarda`).
- **Desfecho** (`prioridades_v2_avaliar_retidas`): pelo gatilho `prioridades_v2_retidas`, quando a anterior
  sai de Nova/Em Análise, e pelo cron de 10 min, quando o prazo acaba. Anteriores todas Resolvidas:
  Reprovada; alguma Retornada, Rejeitada ou excluída: Ag. Conferência; prazo acabou com alguma em
  andamento: enviada à UPJ. `prioridades_v2_encerrar_retencao` volta para Ag. Conferência.
- **Reiterada e Urgentíssima automática na UPJ** contam só o que já foi enviado a ela (vale para a v1).
  No TJSP Atende, contam também as em conferência e devolvidas. Retida não conta nem recebe marca.
- **Estatísticas**: a retenção encerra o tempo de conferência; os desfechos automáticos contam como
  Aprovada ou Reprovada.
- **v1**: não tem a lista Retidas nem os botões novos, mas mostra o status com o nome certo.
- Telas: `RetencaoCategoria.tsx`, usadas em `DetalheAnotacaoV2.tsx`.

Testes: `scripts/prioridades-v2/teste-v3-pacote-2.sql` (14 grupos) e `RetencaoCategoria.test.tsx`.

## v3.0, Pacote 3 (30/12/2026)

Mockup aprovado pelo Celso. Migration `20261230200000_preferencias_apps.sql`, aplicada nos
testes e na produção em 30/12/2026 (backup antes; anotações conferidas, sem mudança). Teste: `scripts/prioridades-v2/teste-v3-pacote-3.sql`.

- **Preferências** (`PreferenciasV2.tsx`), no Painel de Controle, para todos os perfis: apelido,
  foto e tema.
- **Apelido e foto** ficam em `preferencias_apps` (uma linha por pessoa; só ela lê e grava, por
  RPC). A foto é recortada e reduzida no navegador (JPEG de 256 x 256) e guardada na própria
  linha; o arquivo original não é enviado. Anotações, histórico e Estatísticas continuam com o
  nome do cadastro.
- **Tema:** usa o `dark_mode` de `user_preferences`, o mesmo do Gerenciador. Na folha de estilos,
  toda cor que muda é `var(--pu2e-nome, cor-clara)`, e as variáveis só existem em
  `.pu2[data-tema='escuro']`. Cor nova que precise mudar no escuro segue esse padrão. A impressão
  não define as variáveis e sai clara.
- **Campos pretos:** as regras `html.dark input/select/textarea` de `src/index.css` não alcançam
  mais o que está dentro de `.pu2`, e o tema claro declara `color-scheme: only light`, para o
  navegador não escurecer os campos por conta própria.
- **Celular** (até 760 px): o painel lateral vira menu e os campos ocupam a largura toda. As
  regras são `@media screen`, para não atingir a impressão.

## v3.0, Pacote 4: aplicativo Prazos das UPJs (30/12/2026)

Mockup aprovado e telas testadas pelo Celso. Banco de testes e de produção atualizados em
30/12/2026 (backup antes; anotações conferidas, sem mudança). Branch `prazos-upjs-pacote-4`.

- **Banco:** migration `20261230230000_prazos_upjs.sql`, aditiva. Tabelas `prazos_*` sem acesso
  direto: tudo passa pelas funções `prazos_*`, que decidem o que cada perfil vê e faz. Teste:
  `scripts/prioridades-v2/teste-v3-pacote-4.sql`; dados fictícios: `massa-pacote-4.sql`.
- **Telas:** `src/components/prazos-upjs/` e `src/services/prazosUpjsService.ts`. Reaproveita a
  moldura e `prioridadesV2.css`; `prazosUpjs.css` troca `--pu2-vermelho` e `--pu2-cor-rgb` pelo
  dourado. Cor da identidade nova em `prioridadesV2.css` deve usar essas variáveis.
- **Perfis:** Gestor informa e corrige todas as UPJs; Curador (o Conferente Designado do
  Prioridades) consulta e vê o Histórico; Atendente consulta; Coordenador informa, corrige e
  designa na própria UPJ; Informante informa as categorias designadas; as demais pessoas da UPJ
  só consultam a própria UPJ.
- **Contas:** Em Dia = dia do informe; Mês = dia 1; Quinzena = 1 ou 16; Semana = 1, 8, 15, 22 ou
  29 (sem a 5.ª em fevereiro de 28 dias); Outros é texto e não entra nas contas. A regra existe no
  banco (`prazos_data_ref`) e em `prazosRegras.ts`: mudar uma exige mudar a outra. Nos prazos
  detalhados vale o mais antigo.
- **Card:** `home.card.prazos_upjs`. Quem é designado Informante recebe na hora; os demais, pelo
  Boss Only.
- **Gráficos:** ver o Pacote 5, abaixo.

## v3.0, Pacote 5: Gráficos dos Prazos das UPJs (30/12/2026)

Branch `prazos-upjs-pacote-5`. Migration `20261231120000_prazos_upjs_graficos.sql`, só leitura (sem tabela nova), aplicada nos testes e na produção em 30/12/2026 (backup antes; anotações conferidas, sem mudança).

- **Quem vê:** Gestor (todas as UPJs) e Coordenador (só a própria). `prazos_semanas()` recusa os demais no banco.
- **Semana:** termina na sexta-feira (`prazos_sexta`); vale o último informe dela. São enviados até dois anos.
- **Dias de espera:** da data do prazo até o **dia do informe**. Na tela, usar sempre "dias de espera".
- **"Outros"** (ex.: "Suspenso") não vira número: aparece como nota. Semana sem informe fica pontilhada.
- **Tendência:** mínimos quadrados, reta (3 semanas) ou curva (4). Até 0,5 dia por semana é "estável". Contas em `prazosSeries.ts`.
- **Tela:** `TelaGraficos.tsx` e `GraficoSemanas.tsx` (SVG próprio, sem biblioteca). Abre com as últimas 26 semanas.
- **Saídas:** `graficosSaida.ts`. Impressão em duas folhas, sempre clara (a tabela longa usa mais folhas); Excel com as abas Resumo e Semanas.
- **Cores:** `--gf-1` a `--gf-7`, em ordem fixa por prazo, conferidas para daltonismo nos dois temas. Não trocar uma cor isolada.
- **Testes:** `scripts/prioridades-v2/teste-v3-pacote-5.sql`, `prazosSeries.test.ts` e `TelaGraficos.test.tsx`.

## v3.0, Pacote 7: aplicativo Contatos de Magistrados (30/12/2026)

Código em `src/components/contatos-magistrados/` e `src/services/contatosMagistradosService.ts`;
banco em `20261231200000_contatos_magistrados.sql`; teste em `scripts/prioridades-v2/teste-v3-pacote-7.sql`
(desfaz tudo no fim). Usa a moldura do Prioridades e as peças do Prazos das UPJs, em azul `#006BAD`.

- **Quem usa:** só o TJSP Atende. Gestor (o mesmo do Prioridades), Curador (designado aqui) e
  Atendente (consulta, reporta e imprime). Quem é de UPJ é recusado pelo banco, mesmo com o cartão
  liberado. Permissão do cartão: `home.card.contatos_magistrados`.
- **Contato em um dia** = soma das alterações com início até aquele dia (`contatosRegras.ts`). Cada
  alteração guarda só os campos que mudaram; por isso a agendada não desfaz correções posteriores.
- **Substituição:** entra e sai pela data, sem tarefa agendada. Cada substituto pode ter período,
  e-mail, sala e divisão do trabalho próprios; o padrão é usar e-mail e sala do titular. Não há
  campo de motivo da ausência. Duas substituições da mesma vaga não podem se sobrepor.
- **Versão para Impressão:** modelo do Balcão Virtual, para qualquer dia. Nunca leva sala,
  observações nem campos personalizados (há teste para isso).
- **Dados reais não ficam neste repositório, que é público.** A carga inicial é um arquivo à parte.
  Migration e carga aplicadas na produção em 31/12/2026 (backup antes; anotações conferidas, sem mudança).
- **Caixa "Não é titular: responde pela Vara por designação":** para quem responde de forma contínua
  (nota "responde pela vara" do PDF). Ausência com início e término é substituição.
- **Reaproveitado do Prazos:** `BuscaProcesso` ganhou `dica` e `exigeVara`; `LogPrazos`, `listar`;
  `CreditosPrazos`, `criadoPor`. As telas do Prazos continuam idênticas.

## v3.0, Pacote 8: integração entre os aplicativos (31/12/2026)

Branch `integracao-pacote-8`, migration `20270101100000`, só no banco de testes. Mockup e oito
regras aprovados pelo Celso em 31/12/2026.

- **Prazo da UPJ:** no tipo `prazo-excedido`, a Nova Anotação pede a providência e a entrada na
  fila ou localizador. A conta é só do banco (`prioridades_v2_avaliar_prazo`, interna); a tela usa
  `prioridades_v2_conferir_prazo` (só TJSP Atende) e o envio confere de novo. O cabeçalho da
  migration lista os resultados. `dentro` e `gabinete` param o envio; o Gestor segue com justificativa.
- **Qual prazo vale:** o do sistema do processo; sem ele, o geral; só do outro sistema, não compara.
  Se a UPJ detalhou por tipo (ex.: Mandados e Cartas), a tela pergunta qual é.
- **Registro:** `prazo_upj` (retrato do envio, visível à UPJ) e `prazo_excecao` (interna). Se a UPJ
  ou o tipo mudar na conferência, um gatilho apaga os dois; o histórico conserva.
- **Telas anteriores e v1:** enviam sem a chave `prazo_upj` e continuam aceitas, sem conferência.
- **Contatos da Vara:** `ContatosDaVara.tsx` usa os dados e o cartão do Contatos de Magistrados.
  Só abrem pelo botão "Ver os contatos da Vara", na caixa da localização e, nos tipos cujo
  `aviso_link_label` começa por "Contatos", também no aviso. Um quadro por vez, sob a caixa clicada.
- **Ordem do formulário:** Sistema, UPJ e Vara, quando pedidos, vêm logo depois do Tipo.
- Migration aplicada na produção em 31/12/2026 (backup antes; anotações conferidas, sem mudança).
- Testes: `scripts/prioridades-v2/teste-v3-pacote-8.sql`, `PrazoUpj.test.tsx`, `abrirContatos.test.tsx`,
  `botaoContatos.test.tsx`.

## v3.0, Pacote 9: aplicativo Escala de Atendentes (31/12/2026)

Branch `escala-pacote-9`, migration `20270102100000`, só no banco de testes. Mockup e oito regras
aprovados pelo Celso em 31/12/2026. Código em `src/components/escala-atendentes`.

- **Acesso:** só o Gestor e quem ele libera como Consulta (tela "Equipe e horários"). Quem tem os
  dois perfis fica com a Consulta. Tudo passa pelas funções `escala_at_*`; as tabelas são fechadas.
- **Privacidade:** não há campo de motivo. Para a Consulta, o servidor troca o tipo da ausência por
  `ausente` antes de enviar.
- **Contas:** `escalaRegras.ts`, no navegador. Férias, licença e falta tiram o dia inteiro; consulta,
  atraso e almoço, só as horas. Mede-se no início de cada meia hora.
- **Horários:** expediente e almoço são eventos com data de início; o mais recente vale. Com data
  final, depois dela volta o anterior. Sem expediente informado, a pessoa conta no dia, não no horário.
- **Equipe:** vem do cadastro do Boss Only (`escala_at_sincronizar`). Quem sai fica no passado.
- **Mínimo:** opcional, conferido das 11h às 17h. Só avisa.
- **Dias sem expediente:** a lista `prioridades_dias_sem_expediente`.
- **Dados da pessoa** (migration `20270102110000`): matrícula, home office por dia da semana, unidade
  de origem e aniversário (o ano é opcional). Só o Gestor lê e grava, por funções próprias
  (`escala_at_fichas`, `escala_at_salvar_ficha`); nada disso vai para a Consulta. O Histórico diz o
  que mudou, sem os valores. O home office é informativo: não muda a conta de disponíveis.
- **Carga inicial:** gerada da planilha da equipe, fora deste repositório, porque tem dados reais.
- **Escala antiga:** o cartão novo (`home.card.escala_atendentes`) ocupa o lugar dela na Home. Os
  arquivos (`src/components/escala`) e as tabelas continuam, sem uso.
- Testes: `scripts/prioridades-v2/teste-v3-pacote-9.sql`, `escalaRegras.test.ts`, `telas.test.tsx`.
  Dados fictícios: `massa-pacote-9.sql` (só no banco de testes).
- **Antes da produção:** conferir que a Escala antiga continua sem dados e designar logo a Consulta.

## Pacote C — listas e contadores no servidor (06/12/2026)

**Problema:** na primeira semana de uso, o número do painel lateral não batia com o da lista
(ex.: Aprovadas 482 no painel e 132 na lista). O painel contava todas as anotações no navegador,
mas as listas carregavam só as **200 mais recentes**. Além disso, o painel lia no máximo 1.000
linhas (limite do PostgREST) e passaria a errar também com cerca de 1.000 anotações.

**Solução:** migration `20261206100000_prioridades_v2_listas_no_servidor.sql` (só acréscimos):

| Função | Papel |
|---|---|
| `prioridades_v2_na_lista(chave, perfil, ...)` | Regra única de cada lista. Espelho de `anotacaoNaLista` (`prioridades/prioridadesListas.ts`), conferida em 95.040 combinações |
| `prioridades_v2_visiveis()` | O que o usuário logado pode ver: mesmo resultado da RLS (`prioridades_pode_ver`), calculado de uma vez |
| `prioridades_v2_contadores(perfil, somente_vinculadas)` | Números do painel (total, reiteradas, urgentíssimas) das 11 listas |
| `prioridades_v2_listar(chave, perfil, ..., busca, categoria, somente_minhas, rotulos, limite, offset)` | Uma página da lista ou do Histórico Geral, com `{total, itens}` |
| `prioridades_v2_normalizar(texto)` | Minúsculas e sem acento, para a busca |

No site:
- o painel pede os números ao servidor ao abrir, ao entrar numa lista, depois de cada ação,
  a cada **60 s** e ao voltar para a aba do navegador;
- as listas em andamento vêm inteiras (até 500); as arquivadas (Aprovadas, Reprovadas,
  Resolvidas, Rejeitadas) e o Histórico Geral vêm de **100 em 100**, com "Mostrando X de Y" e o
  botão **Carregar mais**;
- a busca e o filtro de categoria procuram no servidor, em todas as anotações. O navegador
  envia os textos que aparecem nos cartões (`rotulos`: "UPJ IX", "MLE", "Em Análise", rótulo
  do tipo), para a busca achar o que a pessoa vê;
- a ordem continua: urgentíssimas, reiteradas, demais (mais recentes primeiro). No Histórico,
  é só a cronológica;
- o detalhe busca a anotação pelo número (`obterAnotacao`), então abre anotações antigas;
- Designações: "Na fila" conta a fila inteira de Ag. Conferência (antes, só as 300 mais
  recentes).

**Cuidados para quem mexer depois:**
- `prioridades_v2_visiveis()` **repete passo a passo** a regra de `prioridades_pode_ver`. Se a
  visibilidade mudar, mude as duas e rode `scripts/prioridades-v2/teste-pacote-c.sql` (projeto de
  testes), que compara as duas para cada perfil, com e sem designações.
- `prioridades_v2_na_lista` repete `anotacaoNaLista`: mudar uma lista exige mudar as duas.
- `prioridades_v2_na_lista` e `prioridades_v2_normalizar` não têm `SET search_path` **de
  propósito**: assim o Postgres as embute na consulta. Com o `SET`, os contadores levavam
  ~700 ms com 3.000 anotações; sem ele, ~25 ms.
- Testes: `teste-pacote-c.sql` (35 verificações com 3.000 anotações fictícias, com rollback);
  `ListaAnotacoesV2.test.tsx` e `usePrioridadesV2.test.ts` no Vitest. Massa para teste manual
  no localhost: `scripts/prioridades-v2/massa-pacote-c.sql` (300 anotações; o próprio arquivo
  traz o comando para apagá-las).
- Na produção, em 06/12/2026 (623 anotações), 21 usuários reais de todos os perfis foram
  conferidos só com leitura: `visiveis()` igual à RLS e painel igual à lista; maior tempo 45 ms.
- A **v1 não mudou**: continua contando no navegador, com o limite de 1.000 linhas no painel.

## Estatísticas (06/12/2026)

Pedido do Celso e da Dra. Paula Lopes Gomes (Juíza Assessora da Presidência e da
Corregedoria). Tela **Estatísticas** no Painel de Controle, **só para o Gestor** (perfil ou
designação em vigor; o servidor confere com `prioridades_v2_eh_gestor`). Migration
`20261207100000_prioridades_v2_estatisticas.sql` (só acréscimos).

**Regras combinadas com o Celso:**
- um número entra no período pelo que **aconteceu** no período (a aprovação de 02/12 entra em
  dezembro, mesmo que a anotação seja de novembro). Cada anotação conta uma vez por métrica;
- tempos em **horas de dias com expediente** (`prioridades_v2_horas_uteis`: sem sábados,
  domingos e `prioridades_dias_sem_expediente`, como o prazo de 24 h);
- as anotações criadas pelo Gestor direto para a UPJ ficam **fora** de "Aprovadas" no TJSP
  Atende e **dentro** de "Encaminhadas" nas UPJs;
- atendimentos resolvidos do Balcão Virtual: gravados por mês encerrado
  (`prioridades_atendimentos_mensais`) ou digitados na consulta, sem gravar.

**De onde vêm os números:** `prioridades_v2_estat_eventos` lê o histórico e classifica cada passo:
- criada, devolvida, aprovada, reprovada;
- encaminhada, resolvida, retornada, rejeitada;
- conferência: da criação até a 1.ª decisão;
- resposta da UPJ: da entrada como Nova até a decisão, com o tempo até a 1.ª leitura.

`prioridades_v2_estatisticas_periodo` devolve os fatos e as anotações, e a tela soma, ranqueia
e lista (`estatisticas/estatisticasCalculo.ts`). `prioridades_v2_estatisticas_mensal` já
devolve as contagens por mês e UPJ.

**Tela** (`src/components/prioridades-v2/estatisticas/`):
- abas *TJSP Atende* e *UPJs*, cada uma "Por período" e "Mensal";
- botões Listar todas, Por atendente e Por tipo;
- ranking por UPJ e por Vara, com clique para ver as Varas da UPJ;
- tempos por UPJ, do menor para o maior;
- evolução e tendência no mensal. O mês em curso fica marcado com * e fora da tendência;
- **Imprimir / PDF** (janela só com o relatório), **Excel** (uma planilha por bloco) e **CSV**
  (dados brutos).

**Cores:**
- dourado da etiqueta "Nova" nos gráficos de uma série;
- no mensal, cores das etiquetas, combinadas numa ordem aprovada no validador de paleta
  (daltonismo e contraste);
- violeta só na 5.ª série das UPJs, quando as cores do app se esgotam.

**Ajustes pedidos pela Dra. Paula (06/12/2026, migration `20261207110000`):**
- "Por categoria" nos cartões das duas abas "Por período". Ordem no TJSP Atende: Listar todas, Por
  atendente, Por atendente (%), Por categoria, Por tipo;
- "Por atendente (%)". Das anotações que cada pessoa **criou no período** e que foram à
  conferência (sem as diretas do Gestor), quantas foram aprovadas, devolvidas ou reprovadas
  **até hoje**. Vem do campo `coorte` de `prioridades_v2_estatisticas_periodo`. As taxas não
  somam 100%, porque uma anotação devolvida e depois aprovada conta nas duas. No cartão Criadas,
  mostra a participação de cada pessoa no total.

**Testes:**
- `scripts/prioridades-v2/teste-estatisticas.sql` (17 verificações, com rollback; rodar antes
  `massa-estatisticas.sql`, que cria cerca de 1.200 anotações fictícias de jul a dez no
  projeto de testes);
- Vitest: `estatisticasCalculo.test.ts` e `EstatisticasV2.test.tsx`.

## Etapa 1 (histórico)

Commits na branch `prioridades-v2`:

| Commit | Conteúdo |
|---|---|
| `6e316d4` | Moldura (barra superior, painel lateral, fundo), tela inicial, Nova Anotação, card na Home, migration da permissão do card, scripts de teste |
| `89a8377` | Listas (filtro, cartões) e detalhe da anotação com os painéis de cada perfil |

Terceiro commit: Histórico Geral (reaproveita a lista, em ordem cronológica, com "Só as que eu
anotei" para Gestor e Conferente), Log de Acessos, Configurações e Créditos (página do painel,
aberta pelo Painel de Controle; nomes definidos pelo Celso em 22/11/2026, com "Testado e
Aprimorado por" sempre em ordem alfabética). Entram também os ajustes pedidos por ele:
- barra de rolagem do menu à esquerda;
- n.º da anotação no canto inferior direito do cartão;
- "Processo localizado!" centralizado;
- logotipo do menu leva à tela inicial;
- na área Processo, UPJ, Vara e Plataforma numa linha;
- na área Prioridade, um item por linha;
- logotipos Eproc/SAJ em vetor (`assets/logo-*.svg`, cor = `currentColor`). O Eproc foi
  extraído da palavra do SVG do seeklogo, e o SAJ é a versão nova enviada pelo Celso.

Quarto commit: **Designações** no visual novo (`DesignacoesV2.tsx`). Tem interruptor de
vinculação automática, pílulas de categorias por Analista, busca de pessoas e o alternador
designação/perfil permanente, com as regras da v1. Com isso, **todas as telas estão no visual
novo**. O `PrioridadesContent` da v1 só é usado como reserva, para uma tela desconhecida.

### Arquivos da v2

| Arquivo | Papel |
|---|---|
| `PrioridadesV2Modal.tsx` | Moldura, roteamento das telas, detalhe buscado pelo número, regra de abertura (modo do detalhe) |
| `usePrioridadesV2.ts` | Estado (perfil, tela) e números do painel vindos do servidor, atualizados a cada 60 s |
| `prioridadesV2Sessao.ts` | Sessão `atende.prioridades.v2.sessao` (a v1 usa outra chave) |
| `PainelLateralV2.tsx` | Menu por perfil: faixas Atendentes / UPJs / Painel de Controle |
| `TelaInicialV2.tsx` | Saudação, botão grande e resumo clicável |
| `NovaAnotacaoV2.tsx` | Formulário (regras da v1 + correção da consulta automática aos 20 dígitos) |
| `ListaAnotacoesV2.tsx` | `ListaServidorV2` (páginas, busca e categoria pelo servidor) e os cartões |
| `DetalheAnotacaoV2.tsx` | Caixas + painéis: análise UPJ, conferência, resposta, correção |
| `EtiquetasV2.tsx`, `Icone.tsx`, `icones.ts` (gerado) | Etiquetas e ícones embutidos |
| `prioridadesV2Rotulos.ts` | UPJ em romanos, faixas de Varas, siglas e ícones de categoria |
| `prioridadesV2.css` | Todo o visual, sob a classe `.pu2` |

### Decisões de design (aprovadas pelo Celso)

- Fonte Montserrat. Texto `#1E1E1E`, primária `#A11116`, cinza `#5B5A5A`, Nova `#B8620F`,
  Ag. Conferência `#2B7A8C`, texto de exemplo nos campos `#767676`.
- Painel lateral: malha radial + reflexo vinho ("opção D"). Urgentíssima: gradiente
  vermelho → carmim. Reiterada: gradiente framboesa.
  Prévia: `chatbot/prioridades-e-urgencias/prototipos/paleta-e-gradientes.html`.
- Ícones: conjuntos do Iconify do guia das maquetes; Resolvidas, Rejeitadas e Reiteradas
  vêm do Penpot. Ver `scripts/prioridades-v2/README.md`.
- Extrapolações feitas: a UPJ não vê o botão Nova Anotação (o servidor não deixa a UPJ
  criar); o perfil aparece em forma neutra ("Coordenador(a)"); as urgentíssimas aparecem
  primeiro nas listas; a UPJ não vê o histórico nem as observações internas do TJSP Atende.

## Ambiente de testes

- Projeto Supabase de testes: `utjkliwzwmifejqysmsy` (região São Paulo; a DJEN bloqueia
  IP estrangeiro). O repositório local está ligado a ele (`supabase link`).
- `.env` (ignorado pelo Git) aponta o app local para o projeto de testes.
- Dados fictícios: `node scripts/prioridades-v2/seed-testes.mjs`. Usuários
  `*.teste@example.com`; senhas em `.env.usuarios-teste` (ignorado pelo Git).
- App local: `npm run dev` → `http://localhost:5173/gerenciador-scripts/`.
- O login no app é feito pelo Celso (a IA não digita senhas).
- Backup da produção: script `Tribunal Atende/backups-supabase/backup-producao.ps1`,
  fora do repositório (os arquivos têm dados pessoais e de login).

### Demonstração em arquivo único (sem servidor)

Para mostrar v1 e v2 num computador sem permissão de administrador (ex.: do TJSP):
`npm run build:demo` gera `dist-demo/demonstracao-gerenciador.html` (~6 MB), com o app inteiro
(JavaScript, CSS, imagens e fontes) dentro do HTML. Basta copiar o arquivo e abri-lo com dois
cliques no Edge ou Chrome; o login é o dos usuários de teste.

- Configuração separada (`vite.demo.config.ts` + `vite-plugins/arquivoUnicoDemo.ts`); o build
  de produção e o deploy não mudam.
- Só gera se o `.env` apontar para o projeto de **testes**; leva apenas a chave pública (anon).
- Mostra a faixa "DEMONSTRAÇÃO · banco de testes · dados fictícios" no canto da tela.
- Funciona porque o app usa HashRouter e o banco de testes não restringe origens
  (sem `ALLOWED_ORIGINS`). Páginas abertas do disco enviam `Origin: null`: se um dia
  `ALLOWED_ORIGINS` for definido nos testes, a localização deixa de funcionar no arquivo.
- Testado em 23/11/2026, com o arquivo aberto do disco no Edge: tela de login, imagens e acesso
  ao Supabase e às Edge Functions OK. O Celso entrou com um usuário de teste e usou o app.

## Próximos passos

### Pendências (06/12/2026)

- **Backup semanal** da produção com `backup-producao.ps1`: o plano gratuito do Supabase não
  faz backup automático. Abrir o PowerShell antes e chamar o script dali; ele pausa e mostra a
  mensagem se algo der errado.
- Decidir `ALLOWED_ORIGINS` das Edge Functions (ver Etapa 3).
- Confirmar a Vara completada pelo Datajud quando ele voltar a responder.
- v1: o bug da Nova Anotação ao trocar de aba e o limite de 1.000 no painel continuam lá. O
  Celso decide se corrige ou se aposenta a v1.
- Fim do período de convivência: trocar os cards e aposentar a v1.

### Etapa 1

Concluída e publicada no PR #1.

### Etapa 2 — publicada no PR #1 (24/11/2026)

Lista do Celso (22/11/2026), por ordem de importância, com as decisões tomadas:

| Item | O que mudou | Decisão |
|---|---|---|
| **A** Localização | Edge Function `prioridades-localizar` (Datajud + DJEN, chave do Datajud no secret `DATAJUD_API_KEY`). DJEN na hora; Datajud em segundo plano só quando a Vara é desconhecida; a Vara e o Sistema se completam sozinhos. Enviada antes do Datajud, o servidor completa depois (`modo: 'completar'` + `prioridades_v2_completar_vara`, só Vara vazia, só quem criou). Fim do "fallback" para a 1.ª Vara da faixa. | Vara desconhecida: **opcional** para o Atendente (5 Varas da UPJ + "Não sei"); a UPJ vê "Vara a confirmar". |
| **A/C** Competência | Decidida pelo órgão onde o processo está **hoje** (publicação de 1.º grau mais recente da DJEN; sem ela, o Datajud). O final 0100 só decide quando nenhuma fonte sabe. `4189868-…0100` (Santo Amaro) → fora; `4000525-…0373` e `4023574-…0011` (UPJ IX) → dentro. | Aprovado. |
| **C** Exceção | Fora da competência, só o **Gestor** envia, com **justificativa obrigatória** (coluna `competencia_excecao` + histórico `excecao_competencia`) e UPJ escolhida à mão. | Justificativa obrigatória. |
| **D** Urgentíssima | Gestor marca ao criar. | — |
| **E** Anteriores | Aviso dos 120 dias mostra, por anotação, a resposta da UPJ (ou o motivo da reprovação do Gestor) em destaque, com botão **Copiar** (`prioridades_v2_anteriores`). | Inclui o motivo do Gestor (não vai para a UPJ). |
| **F** Regras especiais | Por UPJ + **Categoria** (uma ou "Todas") + Tipo, na tabela nova `prioridades_regras_especiais_v2` (as atuais copiadas como "Todas"). | A v1 continua com a tabela antiga até ser aposentada (as duas não se sincronizam). |
| **G** Descrição Resumida | Coluna `descricao_resumida` (até 100), **opcional**; aparece abaixo do tipo nos cartões e no detalhe; Gestor/Conferente preenchem na conferência. | Não obrigatória (o Atendente foca na detalhada). |
| **H** Conferido por | Gatilho grava `conferido_por_nome` (vale para v1 e v2) + nomes antigos preenchidos. | — |
| **I** Observação da UPJ | Visível a todos, como "Informação a ser repassada ao Solicitante". | — |
| **J/K/L** Tipos | "Possível erro material em peça processual"; "Consta "URGENTE" OU "IMEDIATO" na determinação" (avisos acompanham); novo "Tramitação prioritária – Perito" (sem aviso por ora). Valem também para a v1. | — |
| **M** Tela inicial | UPJ: Urgentíssimas, Reiteradas, Novas (ordem do painel). | — |
| **N** Conferência | Gestor/Conferente alteram todos os campos do Atendente (Solicitante, Tipo, Categoria, Sistema, Vara, Evento, Descrições, Observação), menos o número do processo; alterações em texto legível no histórico (`prioridades_v2_conferir`). | Número do processo errado: devolver ou reprovar. |
| **B** Designações | Coordenador vê o formulário e designa Analistas; `prioridades_v2_designar` trava a UPJ dele no servidor (a função da v1 aceitava qualquer UPJ vinda do navegador). | Aprovado. |

Arquivos novos: `supabase/functions/_shared/localizador.ts` (regras, testadas no Vitest),
`_shared/fontes.ts` (consultas), `functions/prioridades-localizar/`,
`src/services/prioridadesV2Service.ts`, migration `20261123100000_prioridades_v2_etapa2.sql`,
`scripts/prioridades-v2/teste-etapa2.sql` (13 grupos de teste no banco, com rollback) e
`scripts/prioridades-v2/localizar-ao-vivo.mjs` (localizador contra DJEN/Datajud reais).

Observações da etapa 2:
- **Datajud instável**: em 22/11/2026 respondeu HTTP 504 após 60 s em todos os testes (o
  problema é do servidor do CNJ; a chave funciona). O app segue só com a DJEN e deixa a
  Vara "a confirmar". Desde ago/2026 o Datajud também não tem os processos novos do Eproc do
  Foro Central (lacuna de remessa do TJSP).
- O `djen-proxy` pedia só 5 publicações; a função nova pede 100 (a mais recente podia ficar de fora).
- Etapa 3, produção: além das migrations, **publicar a Edge Function** `prioridades-localizar`
  e criar o secret `DATAJUD_API_KEY` (e `ALLOWED_ORIGINS`, como no `djen-proxy`).

### Etapa 3

Backup novo da produção → aplicar as migrations da branch na produção → publicar a Edge
Function `prioridades-localizar` com os secrets → push da branch →
Pull Request → aprovação → merge (publica) → dar a permissão do card v2 aos testadores
pelo Boss Only → período de teste → trocar os cards → aposentar a v1.

**Feito em 23/11/2026, de madrugada (com autorização do Celso):**
- backup novo `backups-supabase/lhofkimrmzyjazfpqesd_2026-11-23_03h15` (igual ao de 22/11,
  exceto sessões de login e 16 linhas do log de acessos);
- migrations `20261122150000` e `20261123100000` aplicadas na produção. Conferido: 128
  anotações intactas; as 116 conferidas ganharam o nome de quem conferiu; tipos na ordem nova;
  9 funções `prioridades_v2_*`; 2 regras copiadas para a tabela v2; gatilho H ensaiado com
  rollback;
- Edge Function `prioridades-localizar` publicada na produção, com o secret `DATAJUD_API_KEY`.
  `ALLOWED_ORIGINS` **não** foi criado, porque a produção não o tem e o `djen-proxy` da v1
  depende disso (criá-lo restringiria também a v1). Fica para decidir depois;
- CLI religado ao projeto de testes.

Depois disso: PR #1 mesclado em 24/11/2026 (`358c22c`), o Celso testou a localização na produção
com login, e a permissão do card foi dada pelo Boss Only. Uso oficial desde 30/11/2026.

O que muda para a v1 assim que as migrations entram (antes de qualquer merge): nomes novos dos
tipos J e K, a opção "Tramitação prioritária – Perito" na lista de tipos (a v1 lê os tipos do
banco e mostra o código nas telas de leitura, sem erro) e o "Conferido por" passa a ser gravado.
Só a produção tem 2 migrations pendentes: `20261122150000` e `20261123100000` (a
`20261019140000`, última da `main`, já estava no backup de 22/11).

**Plano B, se a v1 der problema:**
- Banco: `scripts/prioridades-v2/desfazer-etapa2-v1.sql` desfaz em segundos o que afeta a
  v1 (gatilho H, textos J/K, tipo Perito), sem apagar dados. Para sozinho se alguma anotação
  já usar o tipo Perito. Ensaiado nos testes em 23/11/2026 (resultado idêntico ao backup).
- Site: reverter o commit de merge na `main` (botão "Revert" do PR no GitHub) republica o site
  anterior.
- Backup completo: último recurso. Restaurar volta o banco **inteiro** ao momento do backup e
  perde tudo o que foi feito depois em todos os apps do Gerenciador.
