-- Quem levou a crianca quando a pessoa nao esta cadastrada. Ate aqui o nome
-- vivia dentro da observacao livre, que a propria entrega podia sobrescrever:
-- a unica prova de quem saiu com o aluno se perdia. As linhas antigas ficam
-- com NULL e continuam com o texto original na observacao.
ALTER TABLE acc_retiradas
    ADD COLUMN retirado_por_nome      VARCHAR(160) NULL,
    ADD COLUMN retirado_por_documento VARCHAR(40)  NULL;
