package br.com.alfaschool.backend.infrastructure.persistence.repository;

import br.com.alfaschool.backend.domain.access.estrutura.AccZona;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AccZonaRepository extends JpaRepository<AccZona, UUID> {

    Page<AccZona> findByTenantIdAndDeletedFalse(UUID tenantId, Pageable pageable);

    Page<AccZona> findByTenantIdAndUnitIdAndDeletedFalse(UUID tenantId, UUID unitId, Pageable pageable);

    List<AccZona> findByTenantIdAndUnitIdAndDeletedFalse(UUID tenantId, UUID unitId);

    Optional<AccZona> findByIdAndTenantIdAndDeletedFalse(UUID id, UUID tenantId);

    boolean existsByTenantIdAndUnitIdAndNomeIgnoreCaseAndDeletedFalse(UUID tenantId, UUID unitId, String nome);

    /** Lista com filtro de unidade e busca; parametro nulo nao filtra. */
    @Query("select x from AccZona x where x.tenantId = :tenantId and x.deleted = false "
         + "and (:unitId is null or x.unitId = :unitId) "
         + "and (:q is null or lower(coalesce(x.nome, '')) like lower(concat('%', :q, '%')) or lower(coalesce(x.descricao, '')) like lower(concat('%', :q, '%')))")
    Page<AccZona> buscar(@Param("tenantId") UUID tenantId, @Param("unitId") UUID unitId,
                       @Param("q") String q, Pageable pageable);
}
