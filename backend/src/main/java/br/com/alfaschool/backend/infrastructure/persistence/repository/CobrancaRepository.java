package br.com.alfaschool.backend.infrastructure.persistence.repository;

import br.com.alfaschool.backend.domain.financeiro.Cobranca;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

@Repository
public interface CobrancaRepository extends JpaRepository<Cobranca, UUID> {

    /** Filtro nulo nao restringe. A situacao "vencido" ja chega traduzida em status + periodo. */
    @Query("SELECT c FROM Cobranca c WHERE c.tenantId = :tenantId AND c.deleted = false"
            + " AND (:alunoId IS NULL OR c.alunoId = :alunoId)"
            + " AND (:status IS NULL OR c.status = :status)"
            + " AND (:de IS NULL OR c.vencimento >= :de)"
            + " AND (:ate IS NULL OR c.vencimento <= :ate)"
            + " AND (:q IS NULL OR c.alunoId IN (SELECT a.id FROM Aluno a WHERE a.tenantId = :tenantId"
            + "      AND LOWER(a.nome) LIKE LOWER(CONCAT('%', :q, '%'))))")
    Page<Cobranca> buscar(UUID tenantId, UUID alunoId, String status, LocalDate de, LocalDate ate,
                          String q, Pageable pageable);

    /**
     * Com trava de linha: dois atendentes dando baixa e cancelando a mesma
     * cobranca ao mesmo tempo precisam que o segundo enxergue o que o
     * primeiro gravou.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM Cobranca c WHERE c.id = :id AND c.tenantId = :tenantId AND c.deleted = false")
    Optional<Cobranca> buscarParaAtualizar(UUID tenantId, UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM Cobranca c WHERE c.tenantId = :tenantId AND c.contratoId = :contratoId"
            + " AND c.deleted = false AND c.status = 'pendente' AND c.vencimento > :hoje")
    List<Cobranca> buscarPendentesFuturas(UUID tenantId, UUID contratoId, LocalDate hoje);

    /** Inclui as canceladas: cobranca cancelada nao e' emitida de novo. */
    @Query("SELECT c.contratoId FROM Cobranca c WHERE c.tenantId = :tenantId"
            + " AND c.competencia = :competencia AND c.contratoId IS NOT NULL")
    Set<UUID> contratosJaCobrados(UUID tenantId, String competencia);

    @Query("SELECT COALESCE(SUM(c.valor), 0) FROM Cobranca c WHERE c.tenantId = :tenantId AND c.deleted = false AND c.status = 'pendente' AND c.vencimento < :hoje")
    BigDecimal somarVencido(UUID tenantId, LocalDate hoje);

    @Query("SELECT COALESCE(SUM(c.valor), 0) FROM Cobranca c WHERE c.tenantId = :tenantId AND c.deleted = false AND c.status = 'pendente' AND c.vencimento >= :hoje")
    BigDecimal somarAVencer(UUID tenantId, LocalDate hoje);

    @Query("SELECT COALESCE(SUM(c.valor), 0) FROM Cobranca c WHERE c.tenantId = :tenantId AND c.deleted = false AND c.status = 'pago' AND c.dataPagamento >= :inicio AND c.dataPagamento <= :fim")
    BigDecimal somarRecebido(UUID tenantId, LocalDate inicio, LocalDate fim);

    long countByTenantIdAndStatusAndVencimentoBeforeAndDeletedFalse(UUID tenantId, String status, LocalDate data);

    long countByTenantIdAndStatusAndVencimentoGreaterThanEqualAndDeletedFalse(UUID tenantId, String status, LocalDate data);

    long countByTenantIdAndStatusAndDataPagamentoBetweenAndDeletedFalse(UUID tenantId, String status, LocalDate inicio, LocalDate fim);
}
