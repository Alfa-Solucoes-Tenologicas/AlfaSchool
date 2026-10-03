package br.com.alfaschool.backend.infrastructure.persistence.repository;

import br.com.alfaschool.backend.domain.matricula.Matricula;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MatriculaRepository extends JpaRepository<Matricula, UUID> {
    Page<Matricula> findByTenantIdAndDeletedFalse(UUID tenantId, Pageable pageable);
    List<Matricula> findByTenantIdAndAlunoIdAndDeletedFalse(UUID tenantId, UUID alunoId);
    List<Matricula> findByTenantIdAndTurmaIdAndDeletedFalse(UUID tenantId, UUID turmaId);
    boolean existsByTenantIdAndAlunoIdAndTurmaIdAndDeletedFalse(UUID tenantId, UUID alunoId, UUID turmaId);
    long countByTenantIdAndStatusAndDeletedFalse(UUID tenantId, String status);
    Optional<Matricula> findByNumeroMatriculaAndTenantIdAndDeletedFalse(String numero, UUID tenantId);

    // Novos métodos para o diário de classe
    List<Matricula> findByTenantIdAndTurmaIdAndStatusAndDeletedFalse(UUID tenantId, UUID turmaId, String status);
    Optional<Matricula> findByTenantIdAndIdAndDeletedFalse(UUID tenantId, UUID id);

    boolean existsByTenantIdAndAlunoIdAndTurmaIdAndDeletedFalseAndIdNot(
            UUID tenantId, UUID alunoId, UUID turmaId, UUID id);

    /** Ocupacao da turma. Matricula cancelada nao ocupa vaga. */
    long countByTenantIdAndTurmaIdAndStatusAndDeletedFalse(UUID tenantId, UUID turmaId, String status);

    /**
     * Maior sequencial ja emitido para o prefixo de numero de matricula do ano
     * corrente. Substitui {@code count()}, que contava a tabela inteira —
     * numeracao global, e nao sequencial por escola.
     */
    @org.springframework.data.jpa.repository.Query(
            "select max(m.numeroMatricula) from Matricula m "
          + "where m.tenantId = :tenantId and m.numeroMatricula like concat(:prefixo, '%')")
    String maiorNumeroComPrefixo(
            @org.springframework.data.repository.query.Param("tenantId") UUID tenantId,
            @org.springframework.data.repository.query.Param("prefixo") String prefixo);
}
