import { useState } from "react";
import { accessApi } from "../../services/accessCadastrosApi";
import { Icon } from "../../components/Icon";
import { SeletorAluno } from "../../components/SeletorAluno";
import { BlocoEstado } from "../../components/access/EstadoLista";
import { Aviso } from "../../components/access/Feedback";
import { EVENTOS, CANAIS } from "../../utils/notificacao";
import { nomesDosDias } from "../../utils/diasSemana";
import { STATUS_AUTORIZACAO } from "../../utils/statusAutorizacao";
import { formatarData, formatarDataHora, formatarDuracao, formatarHora } from "../../utils/tempo";
import "../../styles/accessCadastros.css";

const simNao = (v) => (v === null || v === undefined ? "—" : v === true || v === 1 || v === "1" ? "Sim" : "Não");
const dur = (v) => (v === null || v === undefined ? "—" : formatarDuracao(Number(v)));
const hora = (v) => (v ? formatarHora(v) : "—");
const de = (mapa) => (v) => mapa[v] || v || "—";
const cpf = (v) => (v ? String(v).replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : "—");

const PRESENCA = { ABERTA: "Em aberto", FECHADA: "Apurado", AJUSTADA: "Ajustado", INCONSISTENTE: "Inconsistente" };
const RETIRADA = {
  SOLICITADA: "Aguardando", PREPARANDO: "Preparando", PRONTO: "Pronto",
  ENTREGUE: "Entregue", CANCELADA: "Cancelada", NEGADA: "Negada",
};
const ENVIO = {
  PENDENTE: "Na fila", ENVIANDO: "Enviando", ENVIADO: "Enviado", FALHOU: "Falhou",
  EXPIRADO: "Expirou", CANCELADO: "Cancelado",
};
const OCORRENCIA = {
  TENTATIVA_NAO_AUTORIZADA: "Retirada não autorizada", PESSOA_DESCONHECIDA: "Pessoa não reconhecida",
  RESTRICAO_JUDICIAL: "Restrição judicial", RETIRADA_MANUAL: "Retirada manual",
  HORARIO_EXCEDIDO: "Não retirado no horário", EQUIPAMENTO_OFFLINE: "Equipamento fora do ar",
  SAIDA_SEM_REGISTRO: "Saída sem registro", ENTRADA_DUPLICADA: "Entrada duplicada",
};
const NIVEL = { BAIXA: "Baixa", MEDIA: "Média", ALTA: "Alta", CRITICA: "Crítica" };
const TRATO = { ABERTA: "Aberta", EM_TRATATIVA: "Em tratativa", FECHADA: "Fechada" };
const ORIGEM = { ESCOLA: "Escola", PORTAL: "Portal da família" };
const statusAut = Object.fromEntries(Object.entries(STATUS_AUTORIZACAO).map(([k, v]) => [k, v.label]));

/** Cada seção é uma parte da resposta: [chave, título, colunas]. */
const SECOES = [
  ["responsaveis", "Responsáveis", [
    ["nome", "Nome"], ["cpf", "CPF", cpf], ["telefone", "Telefone"], ["email", "E-mail"], ["parentesco", "Parentesco"],
    ["responsavelFinanceiro", "Financeiro", simNao], ["responsavelAcademico", "Acadêmico", simNao],
    ["autorizadoBuscar", "Pode buscar", simNao], ["principal", "Principal", simNao],
  ]],
  ["matriculas", "Matrículas", [
    ["numeroMatricula", "Número"], ["dataMatricula", "Data", formatarData], ["curso", "Curso"], ["turma", "Turma"], ["status", "Situação"],
  ]],
  ["quemPodeRetirar", "Quem pode retirar", [
    ["nome", "Nome"], ["parentesco", "Parentesco"], ["cpf", "CPF", cpf], ["permanente", "Permanente", simNao],
    ["vigenciaInicio", "De", formatarData], ["vigenciaFim", "Até", formatarData], ["diasSemana", "Dias", nomesDosDias],
    ["horaInicio", "Das", hora], ["horaFim", "Às", hora], ["status", "Situação", de(statusAut)], ["origem", "Pedido por", de(ORIGEM)],
  ]],
  ["restricoes", "Restrições judiciais", [
    ["pessoaNome", "Pessoa impedida"], ["numeroProcesso", "Processo"], ["orgaoEmissor", "Órgão"], ["descricao", "Descrição"],
    ["vigenciaInicio", "De", formatarData], ["vigenciaFim", "Até", formatarData], ["ativo", "Ativa", simNao],
  ]],
  ["biometria", "Biometria facial", [
    ["baseLegal", "Base legal"], ["consentimentoObtido", "Consentimento", simNao], ["consentimentoEm", "Dado em", formatarDataHora],
    ["consentimentoVersao", "Termo"], ["consentimentoOrigem", "Como foi dado"], ["consentimentoRevogadoEm", "Revogado em", formatarDataHora],
    ["consentimentoRevogadoMotivo", "Motivo da revogação"], ["ativo", "Ativa", simNao], ["cadastradaEm", "Cadastrada em", formatarDataHora],
    ["gravadaNosEquipamentos", "Equipamentos"],
  ]],
  ["permanencia", "Permanência", [
    ["data", "Data", formatarData], ["primeiraEntrada", "Entrada", hora], ["ultimaSaida", "Saída", hora],
    ["minutosPermanencia", "Tempo", dur], ["minutosPrevistos", "Contratado", dur], ["minutosExcedente", "Excedente", dur],
    ["status", "Situação", de(PRESENCA)],
  ]],
  ["passagensNaPortaria", "Passagens na portaria", [
    ["dataHora", "Data e hora", formatarDataHora], ["sentido", "Sentido", de({ ENTRADA: "Entrada", SAIDA: "Saída", INDEFINIDO: "Não definido" })],
    ["resultado", "Resultado", de({ PERMITIDO: "Permitido", NEGADO: "Negado" })], ["equipamento", "Equipamento"],
  ]],
  ["retiradas", "Retiradas", [
    ["solicitadoEm", "Chegada", formatarDataHora], ["entregueEm", "Entrega", formatarDataHora], ["saidaEm", "Saída efetiva", formatarDataHora],
    ["retiradoPor", "Quem levou"], ["documentoDeQuemRetirou", "Documento", cpf], ["retiradaManual", "Manual", simNao],
    ["motivo", "Motivo"], ["status", "Situação", de(RETIRADA)],
  ]],
  ["ocorrencias", "Ocorrências", [
    ["dataHora", "Data e hora", formatarDataHora], ["tipo", "Tipo", de(OCORRENCIA)], ["gravidade", "Gravidade", de(NIVEL)],
    ["descricao", "Descrição"], ["tratativa", "Tratativa"], ["status", "Situação", de(TRATO)],
  ]],
  ["avisosEnviados", "Avisos enviados à família", [
    ["enviadoEm", "Enviado em", formatarDataHora], ["canal", "Canal", de(CANAIS)], ["evento", "Aviso", de(EVENTOS)],
    ["destino", "Destino"], ["status", "Situação", de(ENVIO)], ["entregueEm", "Entregue em", formatarDataHora], ["lidaEm", "Lido em", formatarDataHora],
  ]],
  ["notas", "Notas", [
    ["dataAvaliacao", "Data", formatarData], ["disciplina", "Disciplina"], ["avaliacao", "Avaliação"], ["nota", "Nota"],
    ["notaRecuperacao", "Recuperação"], ["notaFinal", "Final"], ["obs", "Observação"],
  ]],
  ["frequencia", "Frequência nas aulas", [
    ["data", "Data", formatarData], ["disciplina", "Disciplina"], ["presente", "Presente", simNao], ["status", "Situação"], ["obs", "Observação"],
  ]],
];

const CADASTRO = [
  ["nome", "Nome"], ["cpf", "CPF", cpf], ["rg", "RG"], ["dataNascimento", "Nascimento", formatarData], ["sexo", "Sexo"],
  ["email", "E-mail"], ["telefone", "Telefone"], ["endereco", "Endereço"], ["cidade", "Cidade"], ["estado", "Estado"], ["cep", "CEP"],
  ["nomeResponsavel", "Responsável"], ["telefoneResponsavel", "Telefone do responsável"], ["emailResponsavel", "E-mail do responsável"],
  ["observacoesMedicas", "Observações médicas"], ["cadastradoEm", "Cadastrado em", formatarDataHora], ["atualizadoEm", "Atualizado em", formatarDataHora],
];

const valor = (linha, [chave, , formato]) => {
  const v = linha?.[chave];
  if (formato) return formato(v) || "—";
  return v === null || v === undefined || v === "" ? "—" : String(v);
};

const registrosDe = (bloco) => (Array.isArray(bloco) ? bloco : bloco?.registros || []);

export function LgpdTitularPage() {
  const [aluno, setAluno] = useState(null);
  const [resposta, setResposta] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const dados = resposta?.data;

  const gerar = async (escolhido = aluno) => {
    setCarregando(true);
    setResposta(null);
    const r = await accessApi.get(`/lgpd/aluno/${escolhido.id}`);
    setResposta(r);
    setCarregando(false);
  };

  const baixar = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `dados-do-titular-${String(dados.emitidoEm || "").slice(0, 10) || "aluno"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page">
      <div className="page-header ac-no-print">
        <div>
          <h1 className="page-title">Dados do Titular (LGPD)</h1>
          <p className="page-subtitle">Tudo o que a escola guarda sobre um aluno, para responder ao pedido da família</p>
        </div>
        {dados && (
          <div className="ac-linha-acoes">
            <button className="btn btn-secondary" onClick={baixar}>
              <Icon name="Download" size={14} /> Baixar arquivo
            </button>
            <button className="btn btn-brand" onClick={() => window.print()}>
              <Icon name="Printer" size={14} /> Imprimir
            </button>
          </div>
        )}
      </div>

      <div className="card ac-no-print">
        <div className="card-body">
          <div className="form-field">
            <label className="form-label required" htmlFor="lgpd-aluno">Aluno</label>
            <SeletorAluno
              id="lgpd-aluno"
              aluno={aluno}
              onEscolher={(a) => {
                setAluno(a);
                setResposta(null);
                if (a) gerar(a);
              }}
            />
          </div>
        </div>
      </div>

      <div className="ac-no-print">
        <Aviso tipo="alerta" titulo="Contém dado pessoal e sensível">
          Entregue só ao responsável legal, depois de conferir a identidade. A consulta fica registrada
          na auditoria.
        </Aviso>
      </div>

      {(carregando || (resposta && !resposta.ok)) && (
        <BlocoEstado carregando={carregando} erro={resposta?.erro} onTentarNovamente={() => gerar()} />
      )}
      {!carregando && !resposta && (
        <BlocoEstado vazio icone="Shield" tituloVazio="Escolha um aluno" textoVazio="O relatório aparece aqui, separado por assunto." />
      )}

      {dados && (
        <>
          <p className="ac-meta mb-4">Emitido em {formatarDataHora(dados.emitidoEm)}. {dados.aviso}</p>

          <section className="card mb-4">
            <div className="card-body">
              <h2 className="ac-subcard-titulo">Cadastro</h2>
              <div className="ac-kv">
                {CADASTRO.map((c) => (
                  <div className="ac-kv-item" key={c[0]}>
                    <span className="ac-kv-rot">{c[1]}</span>
                    <span className="ac-kv-val" style={{ overflowWrap: "anywhere" }}>{valor(dados.cadastro, c)}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {SECOES.map(([chave, titulo, colunas]) => {
            const linhas = registrosDe(dados[chave]);
            const aviso = Array.isArray(dados[chave]) ? "" : dados[chave]?.aviso;
            return (
              <section className="card mb-4" key={chave}>
                <div className="card-body">
                  <h2 className="ac-subcard-titulo">{titulo} ({linhas.length})</h2>
                  {aviso && <Aviso tipo="info">{aviso}</Aviso>}
                  {linhas.length === 0 ? (
                    <p className="ac-meta">Nenhum registro.</p>
                  ) : (
                    <div className="table-wrapper">
                      <table className="data-table">
                        <thead><tr>{colunas.map((c) => <th key={c[0]}>{c[1]}</th>)}</tr></thead>
                        <tbody>
                          {linhas.map((l, i) => (
                            <tr key={i}>{colunas.map((c) => <td key={c[0]}>{valor(l, c)}</td>)}</tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
