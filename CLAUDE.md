# AlfaSchool

Plataforma escolar modular. Dois blocos que compartilham os cadastros e se
contratam separadamente:

- **Pedagogico** (pre-existente): cursos, disciplinas, turmas, matriculas,
  diario de classe, frequencia, avaliacoes, notas, boletim, financeiro.
- **Access** (em construcao): controle de acesso, permanencia, retirada
  segura, paineis ao vivo, portal da familia.

## Stack

Backend Spring Boot 3.5.6 / Java 21 / MySQL 8 / Flyway / JWT / Redis.
Frontend React 19 + **JSX puro** (sem TypeScript) + Vite 7, com `fetch`
envelopado em `src/services/api.js`, `react-router-dom` e `lucide-react`.
CSS proprio, sem biblioteca de UI.
Pacote raiz: `br.com.alfaschool.backend`.

## Arquitetura

```
backend/src/main/java/br/com/alfaschool/backend/
├── domain/           entidades JPA; estendem domain/shared/BaseEntity
├── application/      services + controllers + dto (por area)
├── infrastructure/   persistence/repository, config, crypto
├── security/         SecurityConfig, filtros JWT e de tenant
└── shared/           ApiResponse, excecoes
```

**Multi-tenant**: `BaseEntity` tem `tenant_id` e um `@FilterDef`
`tenantFilter`; `security/filter/TenantFilter` popula o `TenantContext`
(ThreadLocal) a partir do JWT. Ainda assim, **filtre por tenant em toda
query** — nao confie num `findById` solto.

**Modulo contratavel**: `@PreAuthorize("isAuthenticated() and
@moduloGuard.has('ACCESS')")`. Tabelas `modulos` / `tenant_modulos`.

**Tempo real**: SSE via `application/access/shared/SseHub`, canais por
(tenant, topico). Nao ha WebSocket.

**Segredos**: senha de equipamento e credencial de provedor passam por
`infrastructure/crypto/SegredoCifrador` (AES-256-GCM, chave
`APP_SECRET_KEY`, minimo 32 caracteres). Nunca em texto plano.

## Ambiente local

```
./scripts/dev.sh up        # banco + api
./scripts/dev.sh restart   # recompila e reinicia
./scripts/dev.sh test      # testes
./scripts/dev.sh reset-db  # apaga e recria o banco

# cenario de demonstracao (Colegio Mundo do Saber) — TRES passos, nesta ordem
SEED="docker exec -i alfaschool-mysql mysql -uroot -palfaschool123 alfaschool"
$SEED < scripts/seed-mundo-do-saber.sql   # cria a escola
./scripts/dev.sh restart                  # PermissaoSeeder cria os perfis dela
$SEED < scripts/seed-mundo-do-saber.sql   # liga cada pessoa ao seu perfil

# fluxo completo contra a API, pelo simulador de leitor
./scripts/smoke-fluxo-completo.sh
```

O smoke exercita entrada, chegada do responsavel, fila, preparo, entrega,
saida efetiva e replay. **Rode-o antes de dar qualquer entrega por
pronta**: ele ja pegou tres bugs de integracao que os testes unitarios
nao viam, porque cada fatia passava isolada.

Para o simulador funcionar, a API precisa subir com
`ACCESS_SIMULADOR=true` (o `dev.sh` ja faz isso em desenvolvimento).

**Interface em http://localhost:5173** — e' esta que se abre no navegador.
A 8083 e' a API REST: acessar ela direto so' devolve JSON.
phpMyAdmin em http://localhost:8082.
Usuario inicial: `superadmin@alfaschool.com`.

### Sobe sozinho quando o Windows liga

`~/projetos/.boot/subir-stacks.sh` (chamado pela tarefa agendada
`VixCard-Boot`, no logon) roda `./scripts/dev.sh boot` para este projeto.

`boot` nao e' `up`. Ele **nao recompila** se o jar e o `frontend/dist` ja
existem — no boot isso derruba o tempo de minutos para ~30s — e **nao sobe
o Vite**: o acesso de fora e' pela 8085, que serve o build estatico, e um
servidor de desenvolvimento ligado o dia inteiro sem ninguem editando
codigo e' so' memoria gasta. Se um artefato faltar, ele constroi.

O boot **nao** usa `docker compose up -d` neste projeto, de proposito: o
compose tem um servico `backend` que roda uma IMAGEM, e no WSL ela fica
velha (ver "Armadilha do Docker no WSL", abaixo). Ja atendeu a 8083
devolvendo 400 no login com o codigo do disco correto.

### Acesso pelo Mac sem tunel (Tailscale)

O Mac e a maquina Windows estao no mesmo tailnet, entao o caminho mais
curto nao precisa de tunel nenhum:

    http://home:8085        (ou http://100.94.208.80:8085)

`home` e' o no Windows no Tailscale; o `portproxy` que o `dev.sh` refaz
encaminha a 8085 para o WSL. Funciona depois de qualquer reinicio, sem
abrir terminal em lugar nenhum.

O tunel SSH continua valendo para quem quiser `localhost` no Mac — ver
abaixo.

### Acesso pelo navegador no Mac

O Mac chega nesta maquina por **tunel SSH**, nao por localhost. As portas
precisam estar no tunel; se nao estiverem, o navegador responde
`ERR_CONNECTION_REFUSED` mesmo com tudo no ar.

**Use o modo remoto**, que serve tudo numa porta so':

```
./scripts/dev.sh remoto            # aqui, no WSL
ssh -N -L 8085:localhost:8085 dev  # no Mac
```

Depois, `http://localhost:8085` no Mac.

Por que nao o Vite na 5173: ele depende de um websocket de HMR que
atravessa tunel mal, e exige encaminhar duas portas em vez de uma. O
sintoma de tunel incompleto e' traicoeiro — a pagina carrega (do cache,
ou pela porta que esta encaminhada) e o login morre com
**"Failed to fetch"**, que parece erro de backend e nao e'.

Para nao repetir a cada sessao, acrescente ao tunel do launchd:

```
LocalForward 8085 localhost:8085
```

O preco do modo remoto e' nao ter hot reload: depois de mexer no
frontend, rode `./scripts/dev.sh remoto` de novo.

### Acesso pelo navegador no Windows

Esta maquina **nao** usa o encaminhamento automatico de localhost do WSL:
o acesso depende de entradas `netsh portproxy` explicitas, e o IP do WSL
**muda a cada reinicio**. Quando isso acontece as entradas apontam para o
vazio e o Chrome responde `ERR_CONNECTION_REFUSED` mesmo com tudo no ar
do lado Linux. O `dev.sh up` refaz o encaminhamento sozinho; para
refazer a mao, `./scripts/dev.sh portproxy`.

### Armadilha do Docker no WSL

`docker compose build backend` pode gerar uma imagem com **arquivos
antigos**: o Docker Desktop serve um contexto obsoleto do filesystem do
WSL, e isso persiste mesmo com `--no-cache`. O sintoma tipico e' o Flyway
falhando numa migration que ja foi corrigida no disco. Por isso
`scripts/dev.sh` compila por bind mount e roda o jar pronto. Se for
buildar a imagem, confira o conteudo antes de confiar nela.

## Convencoes

- Entidades **sem Lombok**: getters/setters explicitos.
- Enums de dominio do modulo de acesso em `domain/access/shared/`,
  mapeados com `@Enumerated(EnumType.STRING)`.
- DTOs sao `record` com factory `from(entity)`. Sem MapStruct.
- Controllers devolvem `ResponseEntity<ApiResponse<T>>`.
- Erros: `ResponseStatusException` com mensagem em portugues.
- Comentarios explicam o **porque** (regra de negocio, armadilha de
  producao), nao o obvio.
- No frontend, nada de `alert()` nem `confirm()` nativos: use `Modal.jsx`
  e mensagens na propria tela.
- O JSON da API e' **camelCase** (nao ha PropertyNamingStrategy).
- Migrations sequenciais `V<n>__<assunto>.sql`. Rode `./scripts/dev.sh
  reset-db` e confirme que aplicam do zero antes de commitar.

### Cadastro: onde cada validacao mora

- **Formato e faixa no DTO** (`@Email`, `@Pattern`, `@Size`, `@Min`,
  `@PastOrPresent`). O Bean Validation devolve todos os campos errados numa
  resposta so'; o service fica com o que e' regra de negocio. `@Size` tem de
  bater com o `length` da coluna — maior que a coluna faz o campo passar na
  validacao e morrer no banco.
- **UF, CEP e telefone**: use as constantes de `shared/validacao/Formatos`.
- **CPF** e' persistido **so' em digitos** (`shared/validacao/CpfUtils`), em
  aluno, responsavel, professor, pessoa autorizada e restricao. Comparar a
  string crua deixava "111.444.777-35" e "11144477735" virarem dois cadastros
  da mesma pessoa — e a restricao judicial, que casa por digitos, nao achava o
  responsavel gravado com mascara.
- **Id vindo do corpo da requisicao** (`unitId`, `cursoId`, `alunoId`,
  `turmaId`) passa por `application/shared/ReferenciasDoTenant` antes de
  gravar. A FK do banco nao conhece tenant: o id da turma de outra escola a
  satisfaz e grava vinculo entre escolas. E quando a FK barra, o erro chega
  como SQLState 23000, indistinguivel de chave duplicada — o cliente recebia
  "ja existe um registro" para um id que nao existe.
- **Nome e' trimado** antes de comparar e de gravar: sem isso `"Curso"` e
  `"  Curso  "` passavam pela checagem de duplicidade.
- **Vocabulario fechado** (`@Pattern` no DTO + lista na tela), sempre no valor
  canonico minusculo e sem acento:
  - turno: `manha`, `tarde`, `noite`, `integral`
  - status de turma: `planejada`, `em_andamento`, `encerrada`, `suspensa`
  - status de professor: `ativo`, `inativo`, `licenca`
  - tipo de matricula: `regular`, `transferencia`, `rematricula`, `especial`

  A tela guarda o rotulo a parte (`TURNO_LABELS`, `STATUS_LABELS`). Ela gravava
  `"Manha"` enquanto o banco usava `"manha"`: duas grafias na mesma coluna sao
  dois grupos em qualquer relatorio.
- **Nao invente vocabulario.** `statusAcademico` da matricula e `tipo` do
  responsavel ficaram sem `@Pattern` de proposito: nao existe no sistema uma
  lista definida para eles.

## Regras de negocio que nao podem ser violadas

1. **Reconhecer o responsavel nao entrega o aluno.** Chegada, entrega e
   saida efetiva sao tres eventos com tres carimbos de tempo. A
   permanencia so' encerra na saida efetiva.
2. **Autorizacao de retirada, acesso ao portal e recebimento de
   notificacao sao permissoes independentes.**
3. **Restricao judicial tem precedencia sobre qualquer autorizacao.**
4. **Autorizacao temporaria exige data de fim** — para nunca virar
   permanente por esquecimento.
5. **Verificacao de autorizacao falha fechada**: duvida ou erro = negar.
6. **Dia de permanencia inconsistente nao entra em nenhum total.**
7. **Permanencia congelada nao e' recalculada** — fatura emitida nao muda.
8. **Painel de sala mostra apenas os alunos daquela sala.** A URL nao
   autentica; cada TV tem token proprio e revogavel.
9. **Biometria de menor exige base legal e consentimento registrados**
   antes de ir para qualquer equipamento (LGPD Art. 11 e 14).
10. **Notificacao automatica nao carrega foto nem dado biometrico.**

## Armadilha de Spring que ja custou caro aqui

Listener anotado com `@TransactionalEventListener(AFTER_COMMIT)` roda
**depois** que a transacao de origem foi encerrada. Um `@Transactional`
comum chamado dali tenta aderir aquela transacao morta: o codigo executa,
o log diz que deu certo e **nada e' persistido**, em silencio.

Todo listener de AFTER_COMMIT que escreve precisa de
`@Transactional(propagation = REQUIRES_NEW)`. Foi assim que a permanencia
e a fila de retirada calculavam tudo sem gravar linha nenhuma.

Pelo mesmo motivo, metodo `@Scheduled` que toca repositorio precisa de
`@Transactional`: o `TenantRepositoryAspect` aplica o filtro de tenant do
Hibernate e exige um EntityManager transacional.
