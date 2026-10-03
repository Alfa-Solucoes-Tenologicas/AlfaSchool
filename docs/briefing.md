# Briefing — AlfaSchool

**Data**: 2026-10-03
**Origem**: derivado do codebase e da documentação existente (`README.md`,
`CLAUDE.md`, `frontend/brand/README.md`, 54 migrations, código). As dimensões
que nenhum arquivo respondia estão em "Itens a Definir" — não foram inventadas.

---

## 1. Visão e Propósito

Plataforma de gestão escolar cujo diferencial é o **controle de acesso e a
retirada segura de alunos**.

A tese do produto, nas palavras do próprio README: na saída da escola três
coisas acontecem em momentos diferentes — o responsável **chega** e é
reconhecido na portaria; a criança é **preparada** e entregue; a criança
**sai** de fato, cruzando o leitor. A maioria dos sistemas trata isso como um
evento só. O AlfaSchool trata como três, cada um com hora própria.

É o que permite à escola responder, meses depois e com precisão, à pergunta
que importa: *quem levou essa criança, quando, e com qual autorização?*

Dessa decisão nasce o resto do sistema: a fila de retirada, os painéis nas
salas, o portal da família, a apuração de permanência e a cobrança de hora
excedente.

Faz parte da família Alfa, junto com AlfaJornada (ponto), AlfaGym (academias)
e AlfaControl (controle de acesso) — compartilha com elas o padrão visual de
login e de logo.

---

## 2. Usuários e Stakeholders

### Perfis dentro da escola (7)

| Perfil | O que vê |
|---|---|
| Diretor | tudo dentro da escola |
| Coordenação | operação do dia: fila, presença, ocorrências |
| Secretaria | cadastros, matrículas e autorizações |
| Professor | diário, notas e frequência |
| Portaria | fila e ocorrências |
| Financeiro | planos, contratos e excedentes |
| Responsável | só o portal da família |

A tela mostra o que o perfil permite — a portaria não vê financeiro, o
professor não vê permissões. São 46 permissões distribuídas nesses 7 perfis,
que viajam no claim `perms` do JWT (mudança de permissão **só vale no próximo
login**).

### Consumidores sem login

- **Painel de sala**: uma Smart TV por sala, sem login. A URL não autentica;
  cada TV tem token próprio e revogável. A tela só informa — não tem botão.
- **AlfaSync**: agente Python que roda na escola e conversa com os leitores
  Control iD pelo protocolo `.fcgi`. Ele **puxa** tarefas; não existe
  "sincronizar agora" empurrado pelo servidor.

### Stakeholders

- **Felipe** — desenvolvimento e decisão técnica.
- **Rossini** — sócio/stakeholder; o repositório é público sob a conta
  `rossini06`, e o `README.md` foi escrito para ele entender o produto sem
  ler código. `[inferido do histórico do repositório]`
- **Ricardo** — consultado sobre o painel de sala de aula (a tela que fica
  aberta para os pais). `[inferido do histórico de decisão]`

---

## 3. Escopo

### Funcionando e verificado contra a API

- Cadastros (alunos, responsáveis, professores, cursos, disciplinas, turmas,
  matrículas)
- Diário de classe, frequência, avaliações, notas, boletim
- Financeiro (planos, contratos, cobranças)
- Fila de retirada ao vivo, painéis de sala, autorizações, restrições
  judiciais
- Permanência e hora excedente
- Portal da família
- Sete relatórios: movimentações, permanência, excedentes, retiradas, tempo
  de espera, acessos negados e ocorrências
- Permissões e os direitos de LGPD (consentimento, revogação, relatório do
  titular)
- Tutorial embutido em *Como usar o sistema*, montado a partir das permissões
  de quem está logado, com busca por dúvida escrita em linguagem normal

### Em aberto

- **Administração da plataforma**: Redes de Ensino e Painel SaaS — telas que
  só o superadministrador usa. Faltam endpoints de criação/edição; 5 KPIs do
  painel SaaS não têm equivalente no backend.
- **Política de retenção**: por quanto tempo guardar registro de portaria e
  histórico escolar é decisão da escola, não do sistema — depende dos prazos
  legais que a escola adotar.

### Fora de escopo (decidido)

- **Botão no painel de sala.** O cartão da criança sai da TV quando ela passa
  o rosto no leitor de saída, não quando alguém clica. Ninguém tem acesso a
  funcionalidade pela TV.
- **WebSocket.** Tempo real é SSE.
- **TypeScript no frontend.** JSX puro, por decisão.
- **Push de sincronização para os leitores.** O agente puxa.

---

## 4. Prioridades e Trade-offs

1. **Rastreabilidade acima de conveniência.** Três eventos com três carimbos,
   mesmo que um só fosse mais simples de implementar e de operar.
2. **Falha fechada.** Dúvida ou erro na verificação de autorização = negar.
3. **LGPD não é rodapé.** O produto lida com dado de criança; biometria de
   menor exige base legal e consentimento registrados *antes* de o rosto ir
   para qualquer equipamento.
4. **Teste de integração acima de teste unitário** quando os dois competem: o
   `smoke-fluxo-completo.sh` já pegou três bugs que os unitários não viam,
   porque cada fatia passava isolada.
5. **Sistema com inteligência e de fácil entendimento** — não "com cara de
   programa feito no Excel". Daí o tutorial dinâmico por perfil e a busca de
   ajuda por intenção.

---

## 5. Restrições

### Técnicas (de ambiente, documentadas e já custaram caro)

- **Docker no WSL serve contexto obsoleto**: `docker compose build backend`
  pode gerar imagem com arquivos antigos, mesmo com `--no-cache`. Por isso o
  `dev.sh` compila por bind mount e roda o jar pronto. Não usar
  `docker compose up -d` neste projeto.
- **IP do WSL muda a cada reinício**: o acesso pelo Windows depende de
  entradas `netsh portproxy` explícitas, que o `dev.sh up` refaz.
- **`@TransactionalEventListener(AFTER_COMMIT)` que escreve exige
  `REQUIRES_NEW`** — sem isso o código executa, o log diz que deu certo e
  nada é persistido, em silêncio. Pelo mesmo motivo, `@Scheduled` que toca
  repositório precisa de `@Transactional`.
- **Segredos de laboratório no repositório**: o sistema recusa subir com os
  valores padrão de `APP_JWT_SECRET`, `APP_SECRET_KEY` e senha do
  superadministrador a menos que `APP_PERMITIR_SEGREDOS_PADRAO=true`.

### Regulatórias

LGPD, com dado de criança e biometria — Art. 11 (dado sensível), Art. 14
(criança e adolescente) e Art. 18 (direitos do titular).

### Equipe e prazo

Ver "Itens a Definir".

---

## 6. Stack Técnica

| Camada | Tecnologia |
|---|---|
| Backend | Java 21, Spring Boot 3.5.6, MySQL 8, Flyway, JWT, Redis |
| Frontend | React 19 (JSX puro, sem TypeScript), Vite 7, CSS próprio, lucide-react |
| Tempo real | SSE (`application/access/shared/SseHub`), canais por (tenant, tópico) |
| Agente local | Python, protocolo `.fcgi` dos leitores Control iD |
| Criptografia | AES-256-GCM (`SegredoCifrador`), URLs de foto assinadas por HMAC |

Pacote raiz `br.com.alfaschool.backend`. Camadas: `domain/` (entidades JPA
estendendo `BaseEntity`), `application/` (services + controllers + dto por
área), `infrastructure/`, `security/`, `shared/`.

**Multi-tenant**: `tenant_id` em `BaseEntity` + `@FilterDef tenantFilter` +
`TenantFilter` populando o `TenantContext` (ThreadLocal) a partir do JWT.
Ainda assim, **filtrar por tenant em toda query** — não confiar num `findById`
solto.

**Módulo contratável**: o bloco de acesso é vendido à parte do pedagógico,
guardado por `@PreAuthorize("isAuthenticated() and @moduloGuard.has('ACCESS')")`.

Tamanho de hoje: 540 classes Java, 46 telas React, 54 migrations, 68 tabelas,
421 testes automatizados em 38 arquivos.

Não é monorepo npm — `frontend/` é um pacote só, `backend/` é Maven,
`agent/alfasync/` é Python. Não se aplica pré-flight de `bootstrap-deps.sh`.

---

## 7. Qualidade e Padrões

### Convenções de código

- Entidades **sem Lombok**: getters/setters explícitos.
- DTOs são `record` com factory `from(entity)`. Sem MapStruct.
- Controllers devolvem `ResponseEntity<ApiResponse<T>>`.
- Erros: `ResponseStatusException` com mensagem em português.
- JSON da API é **camelCase** (não há `PropertyNamingStrategy`).
- Comentários explicam o **porquê** (regra de negócio, armadilha de
  produção), não o óbvio.
- No frontend, nada de `alert()` nem `confirm()` nativos: `Modal.jsx` e
  mensagens na própria tela.
- Migrations sequenciais `V<n>__<assunto>.sql`, conferidas com `reset-db`
  antes de commitar.
- `ddl-auto: validate` — deriva entre entidade e schema derruba o boot, de
  propósito.

### Portão de aceitação

`./scripts/smoke-fluxo-completo.sh` antes de dar qualquer coisa por pronta.

### As 10 regras de negócio invioláveis

1. **Reconhecer o responsável não entrega o aluno.** Chegada, entrega e saída
   efetiva são três eventos com três carimbos de tempo. A permanência só
   encerra na saída efetiva.
2. **Autorização de retirada, acesso ao portal e recebimento de notificação
   são permissões independentes.**
3. **Restrição judicial tem precedência sobre qualquer autorização.**
4. **Autorização temporária exige data de fim** — para nunca virar permanente
   por esquecimento.
5. **Verificação de autorização falha fechada**: dúvida ou erro = negar.
6. **Dia de permanência inconsistente não entra em nenhum total.**
7. **Permanência congelada não é recalculada** — fatura emitida não muda.
8. **Painel de sala mostra apenas os alunos daquela sala.** A URL não
   autentica; cada TV tem token próprio e revogável.
9. **Biometria de menor exige base legal e consentimento registrados** antes
   de ir para qualquer equipamento (LGPD Art. 11 e 14).
10. **Notificação automática não carrega foto nem dado biométrico.**

---

## Itens a Definir

| # | Item | Por que está aberto |
|---|---|---|
| 1 | **Prazo e marcos** | Nenhum arquivo do projeto registra data de entrega ou marco comercial. |
| 2 | **Equipe e orçamento** | Não documentado. Hoje o desenvolvimento aparece como individual. |
| 3 | **Visão de 6–12 meses** | Não documentado — não há roadmap no repositório. |
| 4 | **Modelo comercial** | O código tem multi-tenant, módulo contratável e Painel SaaS, o que implica venda a múltiplas escolas, mas preço, plano e quem vende não estão em arquivo nenhum. |
| 5 | **Política de retenção** | Depende dos prazos legais que a escola adotar — decisão do cliente, explicitamente deferida. |
| 6 | **Divergência 46 vs 47 permissões** | O README diz 46; o código tem 47 constantes `PERM_*`. A conferir na auditoria. |

---

## Rastreabilidade

Este briefing alimenta `docs/constitution.md` e as specs em
`docs/specs/<feature>/`. Onde ele divergir do `CLAUDE.md`, o `CLAUDE.md` deve
ser corrigido.
