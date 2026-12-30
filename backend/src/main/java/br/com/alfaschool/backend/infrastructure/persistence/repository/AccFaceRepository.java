package br.com.alfaschool.backend.infrastructure.persistence.repository;

import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.Query;
import br.com.alfaschool.backend.domain.access.biometria.AccFace;
import br.com.alfaschool.backend.domain.access.shared.TitularTipo;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AccFaceRepository extends JpaRepository<AccFace, UUID> {

    /** Resolucao do titular de um evento: device_user_id -> pessoa. */
    Optional<AccFace> findByTenantIdAndDeviceUserIdAndDeletedFalse(UUID tenantId, Long deviceUserId);

    Optional<AccFace> findByIdAndTenantIdAndDeletedFalse(UUID id, UUID tenantId);

    Optional<AccFace> findByTenantIdAndTitularTipoAndTitularIdAndDeletedFalse(
            UUID tenantId, TitularTipo titularTipo, UUID titularId);

    Page<AccFace> findByTenantIdAndDeletedFalse(UUID tenantId, Pageable pageable);

    /** Inclui excluidas: o rosto de um cadastro apagado pode continuar num leitor. */
    List<AccFace> findByTenantId(UUID tenantId);

    /**
     * Rostos que este leitor ainda precisa receber. A condicao repete
     * FaceService.motivoDeBloqueio: sem base legal ou consentimento, nao sai.
     * Quem ja falhou vai para o fim, para um rosto ruim nao segurar os outros.
     */
    @Query("""
            select f from AccFace f
              left join AccFaceSync s on s.faceId = f.id and s.dispositivoId = :leitor
             where f.tenantId = :tenantId
               and (f.deleted = false and f.ativo = true and f.consentimentoObtido = true
                   and f.consentimentoRevogadoEm is null and f.baseLegal is not null and trim(f.baseLegal) <> '')
               and ((s.id is null and :auto = true)
                    or s.status in (br.com.alfaschool.backend.domain.access.shared.StatusFaceSync.PENDENTE,
                                    br.com.alfaschool.backend.domain.access.shared.StatusFaceSync.ENVIADA))
             order by coalesce(s.tentativas, 0), f.deviceUserId
            """)
    List<AccFace> paraGravarNoLeitor(@Param("tenantId") UUID tenantId, @Param("leitor") UUID leitor,
                                     @Param("auto") boolean auto, Pageable pageable);

    /**
     * Rostos que precisam sair deste leitor: os que alguem mandou tirar e os
     * que perderam a autorizacao por qualquer caminho e podem estar la' dentro.
     */
    @Query("""
            select f from AccFace f
              join AccFaceSync s on s.faceId = f.id and s.dispositivoId = :leitor
             where f.tenantId = :tenantId
               and (s.status = br.com.alfaschool.backend.domain.access.shared.StatusFaceSync.REMOCAO_PENDENTE
                    or (not (f.deleted = false and f.ativo = true and f.consentimentoObtido = true
                   and f.consentimentoRevogadoEm is null and f.baseLegal is not null and trim(f.baseLegal) <> '')
                        and s.status <> br.com.alfaschool.backend.domain.access.shared.StatusFaceSync.REMOVIDA
                        and (s.sincronizadoEm is not null
                             or s.codigoErro = 'COMUNICACAO'
                             or s.status in (br.com.alfaschool.backend.domain.access.shared.StatusFaceSync.ENVIADA,
                                             br.com.alfaschool.backend.domain.access.shared.StatusFaceSync.ACEITA))))
             order by s.tentativas, f.deviceUserId
            """)
    List<AccFace> paraRemoverDoLeitor(@Param("tenantId") UUID tenantId, @Param("leitor") UUID leitor,
                                      Pageable pageable);

    List<AccFace> findByTenantIdAndAtivoTrueAndDeletedFalse(UUID tenantId);
}
