-- Normaliza dois campos que o sistema passou a gravar de forma canonica, para
-- que a base existente fique coerente com o codigo novo.
--
-- 1. CPF so' em digitos
--
-- A checagem de duplicidade comparava a string crua: "111.444.777-35" e
-- "11144477735" criavam dois cadastros para a mesma pessoa. Pior no
-- responsavel, porque a restricao judicial casa por CPF so' em digitos — o
-- responsavel gravado com mascara nao casava com a restricao dele.
--
-- 2. Turno da turma em minusculo sem acento
--
-- A tela gravava "Manha" (com acento, maiuscula) enquanto o banco e o padrao
-- do backend usavam "manha". Duas grafias na mesma coluna significam dois
-- grupos em qualquer relatorio por turno, e o selo colorido da lista de
-- turmas nao reconhecia nenhuma das turmas que vieram do seed.

-- --------------------------------------------------------------------------
-- CPF
-- --------------------------------------------------------------------------
-- REGEXP_REPLACE exige MySQL 8 (o projeto usa 8). Nao mexe em NULL.

UPDATE alunos
   SET cpf = NULLIF(REGEXP_REPLACE(cpf, '[^0-9]', ''), '')
 WHERE cpf IS NOT NULL
   AND cpf <> REGEXP_REPLACE(cpf, '[^0-9]', '');

UPDATE responsaveis
   SET cpf = NULLIF(REGEXP_REPLACE(cpf, '[^0-9]', ''), '')
 WHERE cpf IS NOT NULL
   AND cpf <> REGEXP_REPLACE(cpf, '[^0-9]', '');

UPDATE professores
   SET cpf = NULLIF(REGEXP_REPLACE(cpf, '[^0-9]', ''), '')
 WHERE cpf IS NOT NULL
   AND cpf <> REGEXP_REPLACE(cpf, '[^0-9]', '');

UPDATE acc_pessoas_autorizadas
   SET cpf = NULLIF(REGEXP_REPLACE(cpf, '[^0-9]', ''), '')
 WHERE cpf IS NOT NULL
   AND cpf <> REGEXP_REPLACE(cpf, '[^0-9]', '');

-- Em acc_restricoes a coluna e' pessoa_cpf: a restricao pode chegar so' com o
-- nome e o CPF do restringido, sem pessoa autorizada cadastrada ainda.
UPDATE acc_restricoes
   SET pessoa_cpf = NULLIF(REGEXP_REPLACE(pessoa_cpf, '[^0-9]', ''), '')
 WHERE pessoa_cpf IS NOT NULL
   AND pessoa_cpf <> REGEXP_REPLACE(pessoa_cpf, '[^0-9]', '');

-- --------------------------------------------------------------------------
-- Turno
-- --------------------------------------------------------------------------
-- Mapeia as grafias que a tela gravava para o valor canonico. Qualquer outro
-- valor fica como esta': inventar um turno para ele seria pior que deixar
-- visivel que aquela turma precisa de conferencia.

UPDATE turmas SET turno = 'manha'    WHERE LOWER(turno) IN ('manhã', 'manha', 'matutino');
UPDATE turmas SET turno = 'tarde'    WHERE LOWER(turno) IN ('tarde', 'vespertino');
UPDATE turmas SET turno = 'noite'    WHERE LOWER(turno) IN ('noite', 'noturno');
UPDATE turmas SET turno = 'integral' WHERE LOWER(turno) IN ('integral');

-- --------------------------------------------------------------------------
-- UF em maiuscula
-- --------------------------------------------------------------------------
-- O cadastro passou a gravar a sigla em maiuscula; sem isto, "es" e "ES"
-- continuariam separando o mesmo estado em relatorio por regiao.

UPDATE alunos       SET estado = UPPER(estado) WHERE estado IS NOT NULL AND estado <> UPPER(estado);
UPDATE responsaveis SET estado = UPPER(estado) WHERE estado IS NOT NULL AND estado <> UPPER(estado);
UPDATE units        SET state  = UPPER(state)  WHERE state  IS NOT NULL AND state  <> UPPER(state);
