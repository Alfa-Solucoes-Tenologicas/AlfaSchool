package br.com.alfaschool.backend.application.shared;

import br.com.alfaschool.backend.application.shared.AuditoriaInterceptor.Alvo;
import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class AuditoriaInterceptorTest {

    private static final UUID ID = UUID.fromString("11111111-2222-3333-4444-555555555555");

    @Test
    void cadastroSimples() {
        assertThat(AuditoriaInterceptor.alvoDe("/api/v1/alunos")).isEqualTo(new Alvo("ALUNOS", null, null));
        assertThat(AuditoriaInterceptor.alvoDe("/api/v1/alunos/" + ID)).isEqualTo(new Alvo("ALUNOS", ID, null));
    }

    @Test
    void operacaoSobreUmRegistroViraAAcao() {
        assertThat(AuditoriaInterceptor.alvoDe("/api/v1/financeiro/cobrancas/" + ID + "/cancelar"))
                .isEqualTo(new Alvo("FINANCEIRO_COBRANCAS", ID, "CANCELAR"));
    }

    @Test
    void rotaEnormeCabeNaColuna() {
        Alvo alvo = AuditoriaInterceptor.alvoDe("/api/v1/" + "x".repeat(500));
        assertThat(alvo.entidade()).hasSize(100);
    }
}
