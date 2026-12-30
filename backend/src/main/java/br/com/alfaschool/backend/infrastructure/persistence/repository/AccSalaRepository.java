package br.com.alfaschool.backend.infrastructure.persistence.repository;

import br.com.alfaschool.backend.domain.access.estrutura.AccSala;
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
public interface AccSalaRepository extends JpaRepository<AccSala, UUID> {

    Page<AccSala> findByTenantIdAndDeletedFalse(UUID tenantId, Pageable pageable);

    Page<AccSala> findByTenantIdAndUnitIdAndDeletedFalse(UUID tenantId, UUID unitId, Pageable pageable);

    List<AccSala> findByTenantIdAndZonaIdAndDeletedFalse(UUID tenantId, UUID zonaId);

    Optional<AccSala> findByIdAndTenantIdAndDeletedFalse(UUID id, UUID tenantId);

    long countByTenantIdAndZonaIdAndDeletedFalse(UUID tenantId, UUID zonaId);

    /** Lista com filtro de unidade e busca; parametro nulo nao filtra. */
    @Query("select x from AccSala x where x.tenantId = :tenantId and x.deleted = false "
         + "and (:unitId is null or x.unitId = :unitId) "
         + "and (:q is null or lower(coalesce(x.nome, '')) like lower(concat('%', :q, '%')) or lower(coalesce(x.codigo, '')) like lower(concat('%', :q, '%')) or lower(coalesce(x.bloco, '')) like lower(concat('%', :q, '%')))")
    Page<AccSala> buscar(@Param("tenantId") UUID tenantId, @Param("unitId") UUID unitId,
                       @Param("q") String q, Pageable pageable);
}
