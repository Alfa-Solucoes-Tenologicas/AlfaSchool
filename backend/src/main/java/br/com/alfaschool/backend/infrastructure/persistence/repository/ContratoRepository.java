package br.com.alfaschool.backend.infrastructure.persistence.repository;

import br.com.alfaschool.backend.domain.financeiro.Contrato;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface ContratoRepository extends JpaRepository<Contrato, UUID> {

    @Query("SELECT c FROM Contrato c WHERE c.tenantId = :tenantId AND c.deleted = false"
            + " AND (:alunoId IS NULL OR c.alunoId = :alunoId)"
            + " AND (:status IS NULL OR c.status = :status)"
            + " AND (:q IS NULL OR c.alunoId IN (SELECT a.id FROM Aluno a WHERE a.tenantId = :tenantId"
            + "      AND LOWER(a.nome) LIKE LOWER(CONCAT('%', :q, '%'))))")
    Page<Contrato> buscar(UUID tenantId, UUID alunoId, String status, String q, Pageable pageable);

    List<Contrato> findByTenantIdAndAlunoIdAndPlanoIdAndStatusAndDeletedFalse(
            UUID tenantId, UUID alunoId, UUID planoId, String status);

    boolean existsByTenantIdAndPlanoIdAndStatusAndDeletedFalse(UUID tenantId, UUID planoId, String status);

    /**
     * Contratos que ainda geram cobranca. Aluno excluido do cadastro fica de
     * fora: seguir emitindo mensalidade para ele seria cobrar quem ja saiu.
     */
    @Query("SELECT c FROM Contrato c WHERE c.tenantId = :tenantId AND c.deleted = false AND c.status = 'ativo'"
            + " AND c.alunoId IN (SELECT a.id FROM Aluno a WHERE a.tenantId = :tenantId AND a.deleted = false)")
    List<Contrato> buscarFaturaveis(UUID tenantId);

    /** Cross-tenant de proposito: so' a rotina automatica usa. Rede suspensa nao fatura. */
    @Query("SELECT DISTINCT c.tenantId FROM Contrato c WHERE c.deleted = false AND c.status = 'ativo'"
            + " AND c.tenantId IN (SELECT t.tenantId FROM Tenant t WHERE t.active = true AND t.deleted = false)")
    List<UUID> tenantsComContratoAtivo();
}
