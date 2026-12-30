-- =====================================================================
-- V59 — o diario passa a apontar para a matricula, sempre
--
-- As medias casam nota e chamada pela MATRICULA, mas a tela gravava as duas
-- sem matricula_id. O boletim saia "—" e o contorno era rodar um UPDATE a mao
-- depois de cada carga (ver scripts/seed-completo.sh). O servidor agora
-- preenche sozinho; aqui se conserta o que ja' foi gravado.
-- =====================================================================

-- 1. Notas antigas: a matricula do aluno na turma da avaliacao. Prefere a
--    ativa; sem matricula nenhuma, fica NULL (nao ha' o que inventar).
UPDATE notas n
  JOIN avaliacoes a ON a.id = n.avaliacao_id AND a.tenant_id = n.tenant_id
   SET n.matricula_id = (
       SELECT m.id FROM matriculas m
        WHERE m.tenant_id = n.tenant_id
          AND m.aluno_id  = n.aluno_id
          AND m.turma_id  = a.turma_id
          AND m.deleted   = FALSE
        ORDER BY (m.status = 'ativa') DESC, m.created_at DESC
        LIMIT 1)
 WHERE n.matricula_id IS NULL;

-- 2. Chamadas antigas: idem, pela turma da propria chamada.
UPDATE frequencias f
   SET f.matricula_id = (
       SELECT m.id FROM matriculas m
        WHERE m.tenant_id = f.tenant_id
          AND m.aluno_id  = f.aluno_id
          AND m.turma_id  = f.turma_id
          AND m.deleted   = FALSE
        ORDER BY (m.status = 'ativa') DESC, m.created_at DESC
        LIMIT 1)
 WHERE f.matricula_id IS NULL;

-- 3. A chave unica da chamada ignorava o numero da aula: a segunda aula do
--    mesmo dia (aula dupla) batia na primeira e voltava 409. A chave nova e'
--    mais larga que a antiga, entao nenhum dado existente pode viola-la.
UPDATE frequencias SET numero_aula = 1 WHERE numero_aula IS NULL;
ALTER TABLE frequencias
  DROP INDEX uk_frequencia,
  ADD UNIQUE KEY uk_frequencia (aluno_id, turma_id, disciplina_id, data, numero_aula, tenant_id, vivo);

-- 4. Media do ano inteiro tem periodo NULL, e NULL nao colide em chave unica:
--    dava para existir duas medias anuais da mesma disciplina, e a leitura
--    (que espera uma so') quebrava. Fica a mais recente de cada grupo.
UPDATE avaliacoes SET periodo = NULL WHERE TRIM(periodo) = '';
UPDATE medias SET deleted = TRUE WHERE deleted = FALSE AND TRIM(periodo) = '';
UPDATE medias m
  JOIN medias novo
    ON novo.tenant_id     = m.tenant_id
   AND novo.matricula_id  = m.matricula_id
   AND novo.disciplina_id = m.disciplina_id
   AND novo.periodo IS NULL
   AND novo.deleted = FALSE
   AND (novo.updated_at > m.updated_at OR (novo.updated_at = m.updated_at AND novo.id > m.id))
   SET m.deleted = TRUE
 WHERE m.periodo IS NULL AND m.deleted = FALSE;
ALTER TABLE medias
  ADD COLUMN periodo_chave VARCHAR(20) GENERATED ALWAYS AS (IFNULL(periodo, '')) STORED,
  DROP INDEX uk_media_matricula_disc_periodo,
  ADD UNIQUE KEY uk_media_matricula_disc_periodo (matricula_id, disciplina_id, periodo_chave, tenant_id, vivo);

-- 5. A tela aceita nota maxima ate' 100 e a coluna DECIMAL(4,2) so' guarda
--    ate' 99,99: cadastrar disciplina de 0 a 100 falhava ao salvar.
ALTER TABLE disciplinas
  MODIFY COLUMN nota_maxima DECIMAL(5,2) NULL DEFAULT 10.00,
  MODIFY COLUMN peso        DECIMAL(5,2) NULL DEFAULT 1.00;
