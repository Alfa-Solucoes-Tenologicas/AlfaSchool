package br.com.alfaschool.backend.infrastructure.persistence.repository;

import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Query;
import br.com.alfaschool.backend.domain.turma.Turma;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.UUID;

@Repository
public interface TurmaRepository extends JpaRepository<Turma, UUID> {
    Page<Turma> findByTenantIdAndDeletedFalse(UUID tenantId, Pageable pageable);
    List<Turma> findByTenantIdAndCursoIdAndDeletedFalse(UUID tenantId, UUID cursoId);
    Page<Turma> findByTenantIdAndNomeContainingIgnoreCaseAndDeletedFalse(UUID tenantId, String nome, Pageable pageable);
    long countByTenantIdAndDeletedFalse(UUID tenantId);

    long countByTenantIdAndAtivaTrueAndDeletedFalse(UUID tenantId);

    boolean existsByTenantIdAndCursoIdAndDeletedFalse(UUID tenantId, UUID cursoId);

    @Query("SELECT t FROM Turma t WHERE t.tenantId = :tenantId AND t.deleted = false "
         + "AND (:cursoId IS NULL OR t.cursoId = :cursoId) "
         + "AND (:anoLetivo IS NULL OR t.anoLetivo = :anoLetivo) "
         + "AND (:q IS NULL OR LOWER(t.nome) LIKE LOWER(CONCAT('%', :q, '%')) "
         + "     OR LOWER(t.codigo) LIKE LOWER(CONCAT('%', :q, '%')) "
         + "     OR LOWER(t.professorResponsavel) LIKE LOWER(CONCAT('%', :q, '%')))")
    Page<Turma> search(@Param("tenantId") UUID tenantId, @Param("q") String q, @Param("cursoId") UUID cursoId,
                       @Param("anoLetivo") Integer anoLetivo, Pageable pageable);
}
