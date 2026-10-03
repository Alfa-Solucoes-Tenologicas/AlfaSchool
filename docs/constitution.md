<!--
Sync Impact Report
- Version: — → 1.0.0 (criacao)
- Principios criados: I Rastreabilidade dos Tres Eventos; II Falha Fechada;
  III Isolamento de Tenant; IV Minimizacao de Dado de Crianca (LGPD);
  V Verdade pelo Fluxo Completo; VI Veracidade de Dados — Zero Fabricacao;
  VII Autorizacao Pontual para Atos Irreversiveis
- Secoes adicionadas: Padroes de Qualidade; Decisoes de Arquitetura Fechadas;
  Governance
- Secoes removidas: nenhuma
- Artefatos que precisam atualizacao:
  - CLAUDE.md: ALINHADO — as 10 regras invioláveis e as convencoes ja constam;
    acrescentar referencia a este documento quando houver autorizacao para
    commitar
  - docs/briefing.md: ALINHADO (fonte deste documento)
  - docs/specs/*/plan.md: NAO EXISTEM AINDA — Constitution Check se aplica a
    partir da primeira spec
- TODOs pendentes: TODO(RATIFICATION_DATE) — ver Governance
-->

# AlfaSchool Constitution

Esta constituicao governa o AlfaSchool: plataforma escolar multi-tenant cujo
nucleo e o controle de acesso e a **retirada segura de alunos**. O produto
guarda dado biometrico de crianca e responde, meses depois, por quem levou
cada aluno. Os principios abaixo existem porque o custo de erra-los nao e
retrabalho — e uma crianca entregue a quem nao podia levar.

Onde esta constituicao divergir do `CLAUDE.md` local ou do `~/.claude/CLAUDE.md`,
**esta constituicao prevalece** e o outro documento deve ser corrigido.

## Core Principles

### I. Rastreabilidade dos Tres Eventos (NON-NEGOTIABLE)

Reconhecer o responsavel nao entrega o aluno. Chegada do responsavel, entrega
da crianca e saida efetiva sao **tres eventos distintos, com tres carimbos de
tempo proprios**. Colapsar dois deles num so destroi a unica resposta que a
escola precisa dar meses depois: *quem levou essa crianca, quando, e com qual
autorizacao?*

**MUST:**

- Toda retirada registra `chegadaEm`, `entregueEm` e `saidaEm` separadamente;
  nenhum deles pode ser derivado ou copiado de outro.
- A permanencia do aluno so encerra na **saida efetiva** (leitura no leitor de
  saida), nunca na entrega.
- Dia de permanencia inconsistente **nao entra em nenhum total** — nem de
  relatorio, nem de faturamento.
- Permanencia congelada **nao e recalculada**: fatura emitida nao muda
  retroativamente.
- Toda transicao de estado de retirada passa pela `MaquinaEstadosRetirada` e
  registra origem (`OrigemTransicao`) e motivo.

### II. Falha Fechada na Autorizacao (NON-NEGOTIABLE)

Duvida ou erro na verificacao de autorizacao significa **negar**. Um sistema
que libera a crianca porque o servico de autorizacao esta indisponivel e pior
do que um sistema que nao existe, porque a escola confia nele.

**MUST:**

- Indisponibilidade do `AutorizacaoPort` resulta em **negar com 503**, nunca em
  liberar.
- **Restricao judicial tem precedencia sobre qualquer autorizacao**, por
  qualquer caminho de codigo — incluindo a retirada manual da coordenacao — e
  gera ocorrencia de severidade CRITICAL.
- Autorizacao temporaria **exige data de fim**, para nunca virar permanente por
  esquecimento.
- Autorizacao de retirada, acesso ao portal e recebimento de notificacao sao
  **permissoes independentes**: conceder uma nunca concede outra.
- Autorizacao e revalidada no momento da entrega, nao apenas na entrada na
  fila.
- Toda negacao e auditada com motivo legivel e codigo de bloqueio.

### III. Isolamento de Tenant por Consulta

O `@FilterDef tenantFilter` e o `TenantContext` sao rede de seguranca, nao
garantia. Um `findById` solto atravessa escolas.

**MUST:**

- Toda consulta de repositorio filtra por `tenant_id` **explicitamente**; nao
  confiar no filtro do Hibernate como unica barreira.
- Metodo `@Scheduled` que toca repositorio carrega `@Transactional` — o
  `TenantRepositoryAspect` exige EntityManager transacional.
- `SUPER_ADMIN` so e papel valido no tenant master (`document = "MASTER"`);
  nomes de perfil reservados sao bloqueados na criacao e filtrados do claim
  `roles` antes da assinatura do token.
- Painel de sala mostra **apenas os alunos daquela sala**; a URL nao autentica,
  cada TV tem token proprio e revogavel.

### IV. Minimizacao de Dado de Crianca (NON-NEGOTIABLE)

O produto lida com dado sensivel de menor. LGPD Art. 11, 14 e 18 nao sao
rodape: sao requisito funcional.

**MUST:**

- **Biometria de menor exige base legal e consentimento registrados** antes de
  o template ir para qualquer equipamento.
- Revogacao de consentimento **remove o rosto de cada leitor onde ele foi
  gravado**, e equipamentos com falha de remocao sao reportados, nao
  silenciados.
- **Notificacao automatica nao carrega foto nem dado biometrico.**
- Supressao de foto (`exibeFoto=false`) e aplicada **no servidor**, antes de
  serializar — nunca delegada ao cliente.
- URL de foto e assinada por HMAC com validade; nao existe URL de foto
  permanente.
- Senha de equipamento e credencial de provedor passam por `SegredoCifrador`
  (AES-256-GCM). **Nunca em texto plano**, nem em log.
- Relatorio do titular (Art. 18) exclui o template biometrico — metadado
  apenas.

### V. Verdade pelo Fluxo Completo

Teste unitario verde com fluxo quebrado ja aconteceu neste projeto tres vezes:
cada fatia passava isolada. A unica prova de que algo funciona e o fluxo
inteiro contra a API real.

**MUST:**

- `./scripts/smoke-fluxo-completo.sh` roda e passa **antes** de qualquer
  entrega ser declarada pronta.
- Listener `@TransactionalEventListener(AFTER_COMMIT)` que escreve usa
  `@Transactional(propagation = REQUIRES_NEW)` — sem isso o codigo executa, o
  log diz que deu certo e nada e persistido, em silencio.
- Nenhum `catch` engole falha de persistencia com apenas um WARN; `historico_notas`
  ficou com zero linhas por meses exatamente assim.
- `ddl-auto: validate` permanece ligado: deriva entre entidade e schema derruba
  o boot de proposito.
- Migration e conferida com `./scripts/dev.sh reset-db` aplicando do zero antes
  de ser considerada boa.
- Script de verificacao que prepara dado limpa o proprio rastro; dado de teste
  acumulado ja produziu falso diagnostico de bug de producao.

### VI. Veracidade de Dados — Zero Fabricacao (NON-NEGOTIABLE)

**MUST:**

- Nenhum artefato pode conter dado factual inventado. Assinaturas de
  request/response, URLs/endpoints/querystrings e valores concretos
  (financeiros, quantidades, status, IDs, datas, resultados de API) so podem
  ser escritos se vierem de fonte rastreavel (codigo, OpenAPI/Swagger, doc
  oficial, resposta real observada). Esgotadas as fontes, a acao correta e
  **bloqueio humano**, nunca suposicao plausivel. Plausibilidade nao e
  veracidade.
- Achado de auditoria e reportado com o caminho e a linha onde foi observado, e
  com a evidencia (resposta HTTP, log, consulta SQL) que o sustenta.
- Falso alarme identificado e corrigido abertamente, sem reescrever o
  historico: a credibilidade do relatorio vale mais que a aparencia de
  acerto.
- Os aliases de coluna do SQL dos relatorios **sao o contrato com o frontend**;
  renomear um e mudar a API, nao refatorar.

### VII. Autorizacao Pontual para Atos Irreversiveis (NON-NEGOTIABLE)

**MUST:**

- Nunca commitar, criar branch, fazer push, abrir PR ou rodar deploy de
  producao sem **autorizacao explicita** do responsavel pelo projeto.
- Autorizacao e **pontual e nao se estende a acao seguinte**: liberar um commit
  nao libera o push.
- Correcao de auditoria fica no diretorio de trabalho, nao commitada, ate que a
  autorizacao chegue.

## Padroes de Qualidade

**Convencoes de codigo** (qualquer divergencia e defeito, nao estilo):

- Entidades **sem Lombok**: getters e setters explicitos.
- DTOs sao `record` com factory `from(entity)`. Sem MapStruct.
- Controllers devolvem `ResponseEntity<ApiResponse<T>>`.
- Erros: `ResponseStatusException` com mensagem em portugues.
- JSON da API e **camelCase** — nao ha `PropertyNamingStrategy`.
- Enums de dominio do modulo de acesso em `domain/access/shared/`, mapeados com
  `@Enumerated(EnumType.STRING)`.
- Comentario explica o **porque** (regra de negocio, armadilha de producao),
  nunca o obvio.
- Frontend: **nada de `alert()` nem `confirm()` nativos** — `Modal.jsx` e
  mensagem na propria tela.
- Frontend: **JSX puro**, sem TypeScript.
- Toda listagem paginada passa por `shared/web/Paginacao` (teto de 200 por
  pagina).
- Todo endpoint de modulo contratavel e guardado por
  `@PreAuthorize("isAuthenticated() and @moduloGuard.has('ACCESS')")`.

**Acessibilidade**: todo `label` de formulario tem `htmlFor` apontando para o
campo. Este padrao esta **descumprido hoje** em 279 ocorrencias; e divida
reconhecida, nao licenca.

**Segredos**: o boot recusa os valores padrao de `APP_JWT_SECRET`,
`APP_SECRET_KEY` e senha do superadministrador, salvo
`APP_PERMITIR_SEGREDOS_PADRAO=true` (so em laboratorio).

## Decisoes de Arquitetura Fechadas

Reabrir qualquer uma destas exige amendment, nao preferencia:

- **Tempo real e SSE**, nao WebSocket (`application/access/shared/SseHub`,
  canais por tenant e topico).
- **O painel de sala nao tem botao.** O cartao sai da TV quando a crianca passa
  o rosto no leitor de saida. Nenhuma funcionalidade e acessivel pela TV.
- **O agente dos leitores puxa tarefas.** Nao existe "sincronizar agora"
  empurrado pelo servidor.
- **O bloco de acesso e contratavel** separadamente do pedagogico.
- **`docker compose up -d` nao e usado neste projeto.** O Docker no WSL serve
  contexto obsoleto de filesystem mesmo com `--no-cache`; `scripts/dev.sh`
  compila por bind mount e roda o jar pronto.

## Governance

**Autoridade**: esta constituicao prevalece sobre `CLAUDE.md` (local e global),
sobre specs e sobre planos. Divergencia detectada e corrigida no outro
documento, nao aqui.

**Constitution Check**: `/cstk:plan` valida cada plano contra estes principios
antes de gerar tarefas. Plano que viola principio NON-NEGOTIABLE nao avanca.

**Amendment**: mudanca de principio exige (a) justificativa escrita do problema
que o principio atual cria, (b) Sync Impact Report listando os artefatos
afetados, e (c) autorizacao explicita do responsavel pelo projeto. Bump SemVer:
MAJOR remove ou redefine principio de forma incompativel; MINOR acrescenta
principio ou expande secao materialmente; PATCH clarifica sem mudar semantica.

**Excecao**: um principio NON-NEGOTIABLE nao admite excecao pontual — admite
amendment. Os demais admitem excecao registrada no `plan.md` da feature, com o
trade-off escrito.

**Pendencias registradas** (nenhum arquivo do projeto responde; ficam abertas
em vez de serem inventadas):

- TODO(RATIFICATION_DATE): a data abaixo e a da criacao deste documento. A data
  em que o projeto de fato adotou estes principios e anterior e nao esta
  registrada em arquivo nenhum.
- Politica de retencao de registro de portaria e de historico escolar: depende
  dos prazos legais que a escola adotar — decisao do cliente.
- Prazo, equipe, orcamento e roadmap de 6–12 meses: ver "Itens a Definir" em
  `docs/briefing.md`.

**Version**: 1.0.0 | **Ratified**: 2026-10-03 | **Last Amended**: 2026-10-03
