package br.com.alfaschool.backend.application.aluno;

import br.com.alfaschool.backend.shared.TenantReferencia;
import br.com.alfaschool.backend.infrastructure.persistence.repository.UnitRepository;
import br.com.alfaschool.backend.application.access.biometria.FotoStorage;
import br.com.alfaschool.backend.application.access.biometria.FotoUrlAssinada;
import br.com.alfaschool.backend.application.aluno.dto.AlunoRequest;
import br.com.alfaschool.backend.application.aluno.dto.AlunoResponse;
import br.com.alfaschool.backend.domain.aluno.Aluno;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AlunoRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import br.com.alfaschool.backend.shared.validacao.CpfUtils;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.Base64;
import java.util.UUID;

@Service
public class AlunoService {

    private final AlunoRepository alunoRepository;
    private final FotoStorage fotoStorage;
    private final FotoUrlAssinada fotoUrlAssinada;
    private final UnitRepository unitRepository;

    public AlunoService(AlunoRepository alunoRepository,
                        FotoStorage fotoStorage,
                        FotoUrlAssinada fotoUrlAssinada,
                        UnitRepository unitRepository) {
        this.alunoRepository = alunoRepository;
        this.fotoStorage = fotoStorage;
        this.fotoUrlAssinada = fotoUrlAssinada;
        this.unitRepository = unitRepository;
    }

    public Page<AlunoResponse> list(String q, Pageable pageable) {
        UUID tenantId = requiredTenant();
        if (q != null && !q.isBlank()) {
            return alunoRepository.search(tenantId, q, pageable).map(a -> AlunoResponse.from(a, fotoUrlAssinada));
        }
        return alunoRepository.findByTenantIdAndDeletedFalse(tenantId, pageable).map(a -> AlunoResponse.from(a, fotoUrlAssinada));
    }

    public AlunoResponse findById(UUID id) {
        UUID tenantId = requiredTenant();
        Aluno aluno = alunoRepository.findById(id)
                .filter(a -> tenantId.equals(a.getTenantId()) && !Boolean.TRUE.equals(a.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Aluno não encontrado"));
        return AlunoResponse.from(aluno, fotoUrlAssinada);
    }

    @Transactional
    public AlunoResponse create(AlunoRequest request) {
        UUID tenantId = requiredTenant();
        String cpf = cpfNormalizado(request);
        if (cpf != null) {
            alunoRepository.findByTenantIdAndCpfAndDeletedFalse(tenantId, cpf).ifPresent(a -> {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Já existe um aluno cadastrado com este CPF: " + a.getNome() + ".");
            });
        }
        TenantReferencia.exigir(unitRepository, request.unitId(), "Unidade não encontrada nesta escola.");
        Aluno aluno = new Aluno();
        aluno.setTenantId(tenantId);
        applyRequest(aluno, request, cpf);
        return AlunoResponse.from(alunoRepository.save(aluno), fotoUrlAssinada);
    }

    @Transactional
    public AlunoResponse update(UUID id, AlunoRequest request) {
        UUID tenantId = requiredTenant();
        Aluno aluno = alunoRepository.findById(id)
                .filter(a -> tenantId.equals(a.getTenantId()) && !Boolean.TRUE.equals(a.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Aluno não encontrado"));
        String cpf = cpfNormalizado(request);
        if (cpf != null && !cpf.equals(aluno.getCpf())) {
            alunoRepository.findByTenantIdAndCpfAndDeletedFalse(tenantId, cpf).ifPresent(a -> {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                        "Já existe um aluno cadastrado com este CPF: " + a.getNome() + ".");
            });
        }
        TenantReferencia.exigir(unitRepository, request.unitId(), "Unidade não encontrada nesta escola.");
        applyRequest(aluno, request, cpf);
        return AlunoResponse.from(alunoRepository.save(aluno), fotoUrlAssinada);
    }

    @Transactional
    public void delete(UUID id) {
        UUID tenantId = requiredTenant();
        Aluno aluno = alunoRepository.findById(id)
                .filter(a -> tenantId.equals(a.getTenantId()) && !Boolean.TRUE.equals(a.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Aluno não encontrado"));
        aluno.setDeleted(true);
        alunoRepository.save(aluno);
    }

    /**
     * CPF e' opcional no cadastro de aluno (crianca pequena muitas vezes ainda
     * nao tem). Quando vem, vem normalizado so em digitos: a checagem de
     * duplicidade comparava a string crua, entao "111.444.777-35" e
     * "11144477735" criavam dois cadastros para a mesma crianca — e e' o
     * segundo cadastro que depois nao tem autorizacao de retirada nenhuma.
     */
    private String cpfNormalizado(AlunoRequest request) {
        String cpf = CpfUtils.normalizar(request.cpf());
        if (cpf == null) {
            return null;
        }
        if (!CpfUtils.valido(cpf)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY,
                    "CPF inválido. Confira os números digitados.");
        }
        return cpf;
    }

    private void applyRequest(Aluno aluno, AlunoRequest request, String cpfNormalizado) {
        aluno.setNome(request.nome().trim());
        aluno.setCpf(cpfNormalizado);
        aluno.setRg(request.rg());
        aluno.setEmail(request.email());
        aluno.setTelefone(request.telefone());
        aluno.setDataNascimento(request.dataNascimento());
        aluno.setSexo(request.sexo());
        aluno.setEndereco(request.endereco());
        aluno.setCidade(request.cidade());
        aluno.setEstado(request.estado() == null ? null : request.estado().toUpperCase());
        aluno.setCep(request.cep());
        aluno.setNomeResponsavel(request.nomeResponsavel());
        aluno.setTelefoneResponsavel(request.telefoneResponsavel());
        aluno.setEmailResponsavel(request.emailResponsavel());
        aplicarFoto(aluno, request.foto());
        aluno.setObservacoesMedicas(request.observacoesMedicas());
        aluno.setUnitId(request.unitId());
        if (request.ativo() != null) {
            aluno.setAtivo(request.ativo());
        }
    }

    /**
     * A foto entra pelo corpo como data-URI base64 (como o cadastro sempre
     * mandou) e sai gravada no FotoStorage; a linha guarda so' a chave.
     *
     * null = edicao que nao mexe na foto, preserva a atual. Em branco =
     * remover. Data-URI/base64 = nova foto (valida formato e tamanho no
     * FotoStorage.salvar e apaga a anterior).
     */
    private void aplicarFoto(Aluno aluno, String fotoEntrada) {
        if (fotoEntrada == null) {
            return;
        }
        if (fotoEntrada.isBlank()) {
            if (aluno.getFotoKey() != null) {
                fotoStorage.remover(aluno.getFotoKey());
                aluno.setFotoKey(null);
            }
            aluno.setFoto(null);
            return;
        }
        byte[] bytes = decodificarBase64(fotoEntrada);
        String chaveAntiga = aluno.getFotoKey();
        String chave;
        try {
            chave = fotoStorage.salvar(aluno.getTenantId(), bytes);
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, e.getMessage());
        }
        aluno.setFotoKey(chave);
        aluno.setFoto(null); // nao guarda mais base64 na linha do aluno
        if (chaveAntiga != null && !chaveAntiga.equals(chave)) {
            fotoStorage.remover(chaveAntiga);
        }
    }

    /** Aceita "data:image/...;base64,XXXX" ou base64 puro. */
    private static byte[] decodificarBase64(String valor) {
        String limpo = valor;
        int virgula = limpo.indexOf(',');
        if (limpo.startsWith("data:") && virgula > 0) {
            limpo = limpo.substring(virgula + 1);
        }
        limpo = limpo.replaceAll("\\s", "");
        try {
            return Base64.getDecoder().decode(limpo);
        } catch (IllegalArgumentException e) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Foto em base64 inválida.");
        }
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        }
        return tenantId;
    }
}
