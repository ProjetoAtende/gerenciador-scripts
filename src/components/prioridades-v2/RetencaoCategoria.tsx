/**
 * v3, Pacote 2 (mockup aprovado em 30/12/2026):
 *  - Mudar Categoria (UPJ): a anotação volta a ser Nova, na equipe da nova categoria;
 *  - Reter Anotação (Gestor/Conferente): espera a anterior do mesmo processo por 1 a 5 dias úteis.
 * As regras ficam no banco (prioridades_v2_mudar_categoria, _conferir, _avaliar_retidas).
 */
import React, { useEffect, useState } from 'react';
import type { AnotacaoPrioridade, CategoriaAnotacao } from '../../types/Prioridades';
import { STATUS_LABEL } from '../../types/Prioridades';
import {
  categoriasSemAnalistaV2,
  encerrarRetencaoV2,
  mudarCategoriaV2,
  opcoesRetencaoV2,
  type OpcoesRetencaoV2,
} from '../../services/prioridadesV2Service';
import { rotuloCategoria } from '../prioridades/prioridadesCategorias';
import { Icone } from './Icone';
import { SeletorCategoria } from './SeletorCategoria';
import { upjCurta } from './prioridadesV2Rotulos';
import type { Upj } from '../../types/Prioridades';

type Concluir = (mensagem: string) => void | Promise<void>;

const FUSO = 'America/Sao_Paulo';
const dataCurta = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: FUSO });
const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });
const diaSemana = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: FUSO, weekday: 'long' });

export function textoDiasUteis(n: number | null | undefined): string {
  return n === 1 ? '1 dia útil' : `${n ?? 5} dias úteis`;
}

/** "a n.º 10" / "as n.º 10 e n.º 12". */
export function citarAnotacoes(ids: number[]): string {
  const nomes = ids.map((i) => `n.º ${i}`);
  if (nomes.length <= 1) return `a ${nomes[0] ?? 'anterior'}`;
  return `as ${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
}

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const Erro: React.FC<{ texto: string | null }> = ({ texto }) =>
  texto ? (
    <div className="pu2-caixa pu2-caixa-erro" role="alert">
      {texto}
    </div>
  ) : null;

/* ── Mudar Categoria ───────────────────────────────────────────────── */

export const MudarCategoria: React.FC<{
  a: AnotacaoPrioridade;
  upj: Upj | null;
  aberto: boolean;
  setAberto: (v: boolean) => void;
  onConcluir: Concluir;
}> = ({ a, upj, aberto, setAberto, onConcluir }) => {
  const atual = a.categoria ?? '';
  const [nova, setNova] = useState<CategoriaAnotacao | ''>(atual);
  const [semAnalista, setSemAnalista] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) return;
    let ativo = true;
    void categoriasSemAnalistaV2(a.id).then((c) => {
      if (ativo) setSemAnalista(c);
    });
    return () => {
      ativo = false;
    };
  }, [aberto, a.id]);

  if (!aberto) {
    return (
      <div className="pu2-acoes pu2-acoes-previa">
        <span className="pu2-acoes-nota">A providência é de outra equipe da UPJ? Mude a categoria, sem precisar retornar a anotação.</span>
        <button type="button" className="pu2-botao pu2-botao-secundario" onClick={() => setAberto(true)}>
          Mudar Categoria
        </button>
      </div>
    );
  }

  const cancelar = () => {
    setNova(atual);
    setErro(null);
    setAberto(false);
  };

  const confirmar = async () => {
    if (!nova || nova === atual) return;
    setErro(null);
    setEnviando(true);
    try {
      const r = await mudarCategoriaV2(a.id, nova);
      if (!r.sucesso) {
        setErro(r.erro ?? 'Não foi possível mudar a categoria.');
        return;
      }
      await onConcluir(
        `Categoria da anotação n.º ${a.id} alterada de ${atual ? rotuloCategoria(atual) : 'não informada'} para ${rotuloCategoria(nova)}. Ela voltou a ser Nova.`
      );
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="pu2-bloco pu2-bloco-formulario">
      <fieldset className="pu2-campo" style={{ border: 0, padding: 0, margin: '0 0 14px' }}>
        <legend className="pu2-rotulo">
          Mudar Categoria <span className="nota">(categoria atual: {atual ? rotuloCategoria(atual) : 'não informada'})</span>
        </legend>
        <SeletorCategoria nome="pu2-mudar-cat" valor={nova} onChange={setNova} />
      </fieldset>
      {nova && nova !== atual && semAnalista.includes(nova) && (
        <div className="pu2-caixa pu2-caixa-aviso" role="status">
          Nenhum Analista da {upjCurta(upj)} está habilitado para {rotuloCategoria(nova)}. Por enquanto, só a Coordenação verá esta anotação.
        </div>
      )}
      <p className="pu2-ajuda">A anotação volta a ser Nova, para a equipe da nova categoria. A data de chegada à UPJ não muda.</p>
      <Erro texto={erro} />
      <div className="pu2-acoes">
        <button type="button" className="pu2-botao pu2-botao-secundario" onClick={cancelar} disabled={enviando}>
          Cancelar
        </button>
        <button
          type="button"
          className="pu2-botao pu2-botao-primario"
          onClick={() => void confirmar()}
          disabled={enviando || !nova || nova === atual}
        >
          {enviando ? 'Registrando…' : 'Confirmar mudança'}
        </button>
      </div>
    </div>
  );
};

/* ── Reter Anotação ────────────────────────────────────────────────── */

/** Quem está em andamento na UPJ e a data de cada prazo, calculados no servidor. */
export function useOpcoesRetencao(anotacaoId: number, ligado = true): OpcoesRetencaoV2 | null {
  const [opcoes, setOpcoes] = useState<OpcoesRetencaoV2 | null>(null);
  useEffect(() => {
    if (!ligado) return;
    let ativo = true;
    void opcoesRetencaoV2(anotacaoId).then((o) => {
      if (ativo) setOpcoes(o);
    });
    return () => {
      ativo = false;
    };
  }, [anotacaoId, ligado]);
  return opcoes;
}

export const ReterAnotacao: React.FC<{
  opcoes: OpcoesRetencaoV2 | null;
  aberto: boolean;
  setAberto: (v: boolean) => void;
  enviando: boolean;
  erro: string | null;
  onReter: (dias: number) => void;
}> = ({ opcoes, aberto, setAberto, enviando, erro, onReter }) => {
  const [dias, setDias] = useState(5);
  const aguarda = opcoes?.aguarda ?? [];
  const ids = aguarda.map((x) => x.id);
  const varias = ids.length > 1;

  if (!aberto) {
    return (
      <div className="pu2-acoes pu2-acoes-previa">
        <span className="pu2-acoes-nota">
          {!opcoes
            ? 'Verificando se há outra anotação deste processo na UPJ…'
            : aguarda.length === 0
              ? 'Só é possível reter quando há outra anotação do processo Nova ou Em Análise na UPJ.'
              : varias
                ? `${maiuscula(citarAnotacoes(ids))}, do mesmo processo, ainda estão em andamento na UPJ. Você pode esperar antes de enviar esta.`
                : `A n.º ${ids[0]}, do mesmo processo, ainda está ${STATUS_LABEL[aguarda[0].status]} na UPJ. Você pode esperar antes de enviar esta.`}
        </span>
        <button type="button" className="pu2-botao pu2-botao-secundario" onClick={() => setAberto(true)} disabled={aguarda.length === 0}>
          Reter Anotação
        </button>
      </div>
    );
  }

  const ate = opcoes?.prazos[dias - 1];
  const pulados = (opcoes?.sem_expediente ?? []).filter((d) => ate && d < new Date(ate).toLocaleDateString('en-CA', { timeZone: FUSO }));
  const alvo = citarAnotacoes(ids);

  return (
    <div className="pu2-bloco pu2-bloco-formulario">
      <fieldset className="pu2-campo" style={{ border: 0, padding: 0, margin: '0 0 16px' }}>
        <legend className="pu2-rotulo">Reter Anotação por quantos dias úteis?</legend>
        <div className="pu2-opcoes pu2-opcoes-dias">
          {[1, 2, 3, 4, 5].map((d) => (
            <label key={d} className={`pu2-categoria pu2-opcao${dias === d ? ' marcada' : ''}`}>
              <input type="radio" name="pu2-reter-dias" value={d} checked={dias === d} onChange={() => setDias(d)} />
              <Icone className="radio" nome={dias === d ? 'radio-on' : 'radio-off'} tamanho={20} />
              <span>{d === 1 ? '1 dia' : `${d} dias`}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="pu2-caixa pu2-caixa-aviso pu2-caixa-regras">
        {ate && (
          <strong>
            Retida até {dataCurta(ate)} ({diaSemana(ate)}), às {hora(ate)}.
          </strong>
        )}
        {pulados.length > 0 &&
          ` Sem expediente, não ${pulados.length === 1 ? 'conta' : 'contam'}: ${pulados.map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`).join(', ')}.`}
        <ul>
          {varias ? (
            <>
              <li>Se alguma ({alvo}) continuar Nova ou Em Análise até lá, esta segue para a UPJ e fica Reiterada, com as que estiverem em andamento.</li>
              <li>Se todas forem Resolvidas antes, esta é Reprovada na hora.</li>
              <li>Se todas terminarem antes e alguma for Retornada ou Rejeitada, esta volta para Ag. Conferência.</li>
            </>
          ) : (
            <>
              <li>Se {alvo} continuar Nova ou Em Análise até lá, esta segue para a UPJ e as duas ficam Reiteradas.</li>
              <li>Se {alvo} for Resolvida antes, esta é Reprovada na hora.</li>
              <li>Se {alvo} for Retornada ou Rejeitada antes, esta volta para Ag. Conferência.</li>
            </>
          )}
        </ul>
      </div>
      <p className="pu2-ajuda">
        As correções que você fez acima ficam salvas. UPJ, Vara e Categoria são obrigatórias, porque a anotação pode seguir sozinha para a UPJ.
      </p>
      <Erro texto={erro} />
      <div className="pu2-acoes">
        <button type="button" className="pu2-botao pu2-botao-secundario" onClick={() => setAberto(false)} disabled={enviando}>
          Cancelar
        </button>
        <button type="button" className="pu2-botao pu2-botao-primario" onClick={() => onReter(dias)} disabled={enviando}>
          {enviando ? 'Registrando…' : 'Confirmar retenção'}
        </button>
      </div>
    </div>
  );
};

/** Aviso no topo da anotação Retida. */
export const CaixaRetida: React.FC<{ a: AnotacaoPrioridade }> = ({ a }) => {
  const opcoes = useOpcoesRetencao(a.id);
  const ids = a.retida_aguarda ?? [];
  const abertas = (opcoes?.aguarda ?? []).filter((x) => ids.includes(x.id));
  if (!a.retida_ate) return null;
  const vencida = new Date(a.retida_ate).getTime() <= Date.now();
  return (
    <div className="pu2-caixa pu2-caixa-aviso pu2-prazo">
      <div>
        <div className="pu2-caixa-titulo">
          <Icone nome="retidas" tamanho={20} />
          Aguardando {citarAnotacoes(ids)}
        </div>
        <p style={{ margin: '4px 0 0' }}>
          {abertas.length > 0 && `Situação na UPJ: ${abertas.map((x) => `n.º ${x.id}, ${STATUS_LABEL[x.status]}`).join('; ')}. `}
          {vencida ? 'O prazo terminou: o resultado sai em até 10 minutos.' : 'O destino desta anotação será definido automaticamente.'}
        </p>
      </div>
      <div className="pu2-prazo-relogio">
        <span>Retida até</span>
        <strong>{dataCurta(a.retida_ate)}</strong>
        <small>
          às {hora(a.retida_ate)} ({textoDiasUteis(a.retida_dias)})
        </small>
      </div>
    </div>
  );
};

export const EncerrarRetencao: React.FC<{ a: AnotacaoPrioridade; onConcluir: Concluir }> = ({ a, onConcluir }) => {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const encerrar = async () => {
    setErro(null);
    setEnviando(true);
    try {
      const r = await encerrarRetencaoV2(a.id);
      if (!r.sucesso) {
        setErro(r.erro ?? 'Não foi possível encerrar a retenção.');
        return;
      }
      await onConcluir(`Retenção encerrada. A anotação n.º ${a.id} voltou para Ag. Conferência.`);
    } finally {
      setEnviando(false);
    }
  };
  return (
    <section className="pu2-secao">
      <Erro texto={erro} />
      <div className="pu2-acoes">
        <span className="pu2-acoes-nota">Não quer mais esperar? A anotação volta para Ag. Conferência, e você decide.</span>
        <button type="button" className="pu2-botao pu2-botao-secundario" onClick={() => void encerrar()} disabled={enviando}>
          {enviando ? 'Encerrando…' : 'Encerrar a retenção'}
        </button>
      </div>
    </section>
  );
};
