package br.com.alfaschool.backend.infrastructure.persistence.repository;

import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Query;
import br.com.alfaschool.backend.domain.curso.Curso;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.UUID;

@Repository
public interface CursoRepository extends JpaRepository<Curso, UUID> {
    Page<Curso> findByTenantIdAndDeletedFalse(UUID tenantId, Pageable pageable);
    Page<Curso> findByTenantIdAndNomeContainingIgnoreCaseAndDeletedFalse(UUID tenantId, String nome, Pageable pageable);
    long countByTenantIdAndDeletedFalse(UUID tenantId);
    boolean existsByTenantIdAndNomeIgnoreCaseAndDeletedFalse(UUID tenantId, String nome);
    boolean existsByTenantIdAndNomeIgnoreCaseAndDeletedFalseAndIdNot(UUID tenantId, String nome, UUID id);

    @Query("SELECT c FROM Curso c WHERE c.tenantId = :tenantId AND c.deleted = false "
         + "AND (:modalidade IS NULL OR LOWER(c.modalidade) = LOWER(:modalidade)) "
         + "AND (:q IS NULL OR LOWER(c.nome) LIKE LOWER(CONCAT('%', :q, '%')) "
         + "     OR LOWER(c.codigo) LIKE LOWER(CONCAT('%', :q, '%')))")
    Page<Curso> search(@Param("tenantId") UUID tenantId, @Param("q") String q,
                       @Param("modalidade") String modalidade, Pageable pageable);
}
