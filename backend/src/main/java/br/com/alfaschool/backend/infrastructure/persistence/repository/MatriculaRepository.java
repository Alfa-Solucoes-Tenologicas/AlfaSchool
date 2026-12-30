package br.com.alfaschool.backend.infrastructure.persistence.repository;

import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Query;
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

    /** Linha da lista da turma (ver {@code DiarioTurmaService}). */
    interface AlunoDaTurma {
        UUID getMatriculaId();
        UUID getAlunoId();
        String getNome();
        String getNumeroMatricula();
    }

    /** Alunos com matricula ativa na turma, ja' com o nome: uma consulta so'. */
    @Query("SELECT m.id AS matriculaId, a.id AS alunoId, a.nome AS nome, m.numeroMatricula AS numeroMatricula "
         + "FROM Matricula m, Aluno a "
         + "WHERE a.id = m.alunoId AND a.tenantId = :tenantId AND a.deleted = false "
         + "AND m.tenantId = :tenantId AND m.turmaId = :turmaId AND LOWER(m.status) = 'ativa' AND m.deleted = false "
         + "ORDER BY a.nome, m.numeroMatricula")
    List<AlunoDaTurma> listarAlunosAtivos(@Param("tenantId") UUID tenantId, @Param("turmaId") UUID turmaId);

    @Query("SELECT m FROM Matricula m WHERE m.tenantId = :tenantId AND m.deleted = false "
         + "AND (:alunoId IS NULL OR m.alunoId = :alunoId) "
         + "AND (:turmaId IS NULL OR m.turmaId = :turmaId) "
         + "AND (:status IS NULL OR m.status = :status) "
         + "AND (:anoLetivo IS NULL OR m.turmaId IN (SELECT t.id FROM Turma t "
         + "     WHERE t.tenantId = :tenantId AND t.anoLetivo = :anoLetivo)) "
         + "AND (:q IS NULL OR LOWER(m.numeroMatricula) LIKE LOWER(CONCAT('%', :q, '%')) "
         + "     OR m.alunoId IN (SELECT a.id FROM Aluno a WHERE a.tenantId = :tenantId "
         + "         AND LOWER(a.nome) LIKE LOWER(CONCAT('%', :q, '%'))))")
    Page<Matricula> search(@Param("tenantId") UUID tenantId, @Param("alunoId") UUID alunoId,
                           @Param("turmaId") UUID turmaId, @Param("status") String status,
                           @Param("anoLetivo") Integer anoLetivo, @Param("q") String q, Pageable pageable);

    boolean existsByTenantIdAndTurmaIdAndDeletedFalse(UUID tenantId, UUID turmaId);
}
