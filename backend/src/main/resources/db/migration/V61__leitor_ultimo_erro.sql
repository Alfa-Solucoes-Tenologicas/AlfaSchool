-- O agente passa a contar POR QUE um leitor esta fora (sem rede, senha
-- recusada). Com varios leitores na escola, so' "offline" nao diz qual
-- cabo conferir nem qual senha corrigir.
ALTER TABLE dispositivos ADD COLUMN ultimo_erro VARCHAR(255) NULL;
