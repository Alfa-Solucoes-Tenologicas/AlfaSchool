package br.com.alfaschool.backend.application.responsavel;

import br.com.alfaschool.backend.shared.TenantReferencia;
import br.com.alfaschool.backend.infrastructure.persistence.repository.AlunoRepository;
import br.com.alfaschool.backend.shared.validacao.CpfUtils;
import br.com.alfaschool.backend.application.responsavel.dto.ResponsavelRequest;
import br.com.alfaschool.backend.application.responsavel.dto.ResponsavelResponse;
import br.com.alfaschool.backend.domain.responsavel.Responsavel;
import br.com.alfaschool.backend.infrastructure.persistence.repository.ResponsavelRepository;
import br.com.alfaschool.backend.security.filter.TenantContext;
import br.com.alfaschool.backend.shared.web.Paginacao;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

@Service
public class ResponsavelService {

    private final ResponsavelRepository responsavelRepository;
    private final AlunoRepository alunoRepository;

    public ResponsavelService(ResponsavelRepository responsavelRepository,
                              AlunoRepository alunoRepository) {
        this.responsavelRepository = responsavelRepository;
        this.alunoRepository = alunoRepository;
    }

    public List<ResponsavelResponse> listByAluno(UUID alunoId) {
        UUID tenantId = requiredTenant();
        return responsavelRepository.findByTenantIdAndAlunoIdAndDeletedFalse(tenantId, alunoId)
                .stream().map(ResponsavelResponse::from).toList();
    }

    public Page<ResponsavelResponse> listAll(int page, int size, String search) {
        UUID tenantId = requiredTenant();
        Pageable pageable = Paginacao.de(page, size, Sort.by("nome").ascending());
        if (search != null && !search.isBlank()) {
            return responsavelRepository.searchByNome(tenantId, search, pageable)
                    .map(ResponsavelResponse::from);
        }
        return responsavelRepository.findByTenantIdAndDeletedFalse(tenantId, pageable)
                .map(ResponsavelResponse::from);
    }

    public ResponsavelResponse findById(UUID id) {
        UUID tenantId = requiredTenant();
        return responsavelRepository.findById(id)
                .filter(r -> tenantId.equals(r.getTenantId()) && !Boolean.TRUE.equals(r.getDeleted()))
                .map(ResponsavelResponse::from)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Responsável não encontrado"));
    }

    @Transactional
    public ResponsavelResponse create(ResponsavelRequest request) {
        UUID tenantId = requiredTenant();
        String cpf = cpfNormalizado(request);
        if (cpf != null && responsavelRepository.existsByTenantIdAndCpfAndDeletedFalse(tenantId, cpf)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Já existe um responsável com este CPF.");
        }
        if (request.alunoId() != null) {
            TenantReferencia.exigir(alunoRepository, request.alunoId(), "Aluno não encontrado nesta escola.");
        }
        Responsavel r = new Responsavel();
        r.setTenantId(tenantId);
        applyRequest(r, request, cpf);
        return ResponsavelResponse.from(responsavelRepository.save(r));
    }

    @Transactional
    public ResponsavelResponse update(UUID id, ResponsavelRequest request) {
        UUID tenantId = requiredTenant();
        Responsavel r = responsavelRepository.findById(id)
                .filter(x -> tenantId.equals(x.getTenantId()) && !Boolean.TRUE.equals(x.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Responsável não encontrado"));
        String cpf = cpfNormalizado(request);
        if (cpf != null
                && responsavelRepository.existsByTenantIdAndCpfAndDeletedFalseAndIdNot(tenantId, cpf, id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Já existe um responsável com este CPF.");
        }
        if (request.alunoId() != null) {
            TenantReferencia.exigir(alunoRepository, request.alunoId(), "Aluno não encontrado nesta escola.");
        }
        applyRequest(r, request, cpf);
        return ResponsavelResponse.from(responsavelRepository.save(r));
    }

    @Transactional
    public void delete(UUID id) {
        UUID tenantId = requiredTenant();
        Responsavel r = responsavelRepository.findById(id)
                .filter(x -> tenantId.equals(x.getTenantId()) && !Boolean.TRUE.equals(x.getDeleted()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Responsável não encontrado"));
        r.setDeleted(true);
        responsavelRepository.save(r);
    }

    /**
     * Ver {@code AlunoService#cpfNormalizado}. Aqui a consequencia e' mais
     * direta: a restricao judicial casa por CPF so' em digitos, entao um
     * responsavel gravado com mascara nao casava com a restricao dele.
     */
    private String cpfNormalizado(ResponsavelRequest request) {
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

    private void applyRequest(Responsavel r, ResponsavelRequest req, String cpfNormalizado) {
        r.setAlunoId(req.alunoId());
        r.setNome(req.nome().trim());
        r.setCpf(cpfNormalizado);
        r.setRg(req.rg());
        r.setDataNascimento(req.dataNascimento());
        r.setSexo(req.sexo());
        r.setEstadoCivil(req.estadoCivil());
        r.setProfissao(req.profissao());
        r.setEmpresa(req.empresa());
        r.setTelefone(req.telefone());
        r.setTelefone2(req.telefone2());
        r.setWhatsapp(req.whatsapp());
        r.setEmail(req.email());
        r.setEmailAlternativo(req.emailAlternativo());
        r.setLogradouro(req.logradouro());
        r.setNumeroEndereco(req.numeroEndereco());
        r.setComplemento(req.complemento());
        r.setBairro(req.bairro());
        r.setCidade(req.cidade());
        r.setEstado(req.estado() == null ? null : req.estado().toUpperCase());
        r.setCep(req.cep());
        r.setFoto(req.foto());
        r.setObservacoes(req.observacoes());
        if (req.tipo() != null) r.setTipo(req.tipo());
        if (req.principal() != null) r.setPrincipal(req.principal());
    }

    private UUID requiredTenant() {
        UUID tenantId = TenantContext.getTenantId();
        if (tenantId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Tenant não identificado");
        return tenantId;
    }
}
