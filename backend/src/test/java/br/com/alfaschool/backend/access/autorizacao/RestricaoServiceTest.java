package br.com.alfaschool.backend.access.autorizacao;

import br.com.alfaschool.backend.application.access.autorizacao.RestricaoService;
import br.com.alfaschool.backend.domain.access.autorizacao.Restricao;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccPessoaAutorizadaRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AccRestricaoRepository;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AlunoRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class RestricaoServiceTest {

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    @DisplayName("encerrar guarda o motivo sem perder a descricao da medida")
    void encerrarGuardaMotivo() {
        UUID tenant = UUID.randomUUID();
        UUID id = UUID.randomUUID();
        TenantContext.setTenantId(tenant);
        AccRestricaoRepository repo = mock(AccRestricaoRepository.class);
        Restricao restricao = new Restricao();
        restricao.setTenantId(tenant);
        restricao.setDescricao("Medida protetiva");
        when(repo.findById(id)).thenReturn(Optional.of(restricao));
        when(repo.findByIdAndTenantIdAndDeletedFalse(id, tenant)).thenReturn(Optional.of(restricao));
        when(repo.save(any())).thenAnswer(i -> i.getArgument(0));

        new RestricaoService(repo, mock(AccPessoaAutorizadaRepository.class), mock(AlunoRepository.class))
                .encerrar(id, "Decisão revogada em audiência");

        assertThat(restricao.isAtivo()).isFalse();
        assertThat(restricao.getDescricao())
                .startsWith("Medida protetiva")
                .contains("Decisão revogada em audiência");
    }
}
