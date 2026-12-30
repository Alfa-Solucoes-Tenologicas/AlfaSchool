-- Financeiro: cobranca avulsa, cancelamento/estorno com motivo e trava
-- contra mensalidade em dobro.

-- "vencido" passa a ser situacao DERIVADA da data (pendente com vencimento
-- anterior a hoje), como o dashboard ja contava. Gravar o status criava uma
-- cobranca que a tela nao deixava pagar.
UPDATE cobrancas SET status = 'pendente' WHERE status = 'vencido';

-- Vocabulario fechado, minusculo e sem acento (a tela gravava 'único').
UPDATE planos_financeiros SET periodicidade = LOWER(TRIM(periodicidade));
UPDATE planos_financeiros SET periodicidade = 'unico' WHERE periodicidade IN ('único', 'unico');

-- Um ALTER so': ou entra tudo, ou nada (DDL do MySQL nao tem rollback).
--  * contrato_id nulo   = cobranca avulsa (matricula, material, excedente...)
--  * estorno_pagamento_em guarda a data do pagamento desfeito, que o estorno
--    apaga de data_pagamento
--  * a unicidade e' o que garante que a rotina e o botao "Gerar cobrancas"
--    rodando juntos nao cobrem a mesma competencia duas vezes. As avulsas
--    ficam de fora porque NULL nao colide em chave unica.
ALTER TABLE cobrancas
    MODIFY COLUMN contrato_id CHAR(36) NULL,
    ADD COLUMN cancelamento_motivo  VARCHAR(255) NULL,
    ADD COLUMN estorno_motivo       VARCHAR(255) NULL,
    ADD COLUMN estorno_pagamento_em DATE         NULL,
    ADD CONSTRAINT uk_cobrancas_contrato_competencia UNIQUE (contrato_id, competencia);
