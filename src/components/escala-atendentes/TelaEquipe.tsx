/** Equipe e horários: quem conta, mínimo de Atendentes e quem pode consultar. */
import React, { useCallback, useEffect, useState } from 'react';
import {
  buscarPessoasEscala, configurarEscala, contarPessoa, encerrarConsulta, liberarConsulta, listarConsultas, listarFichas, type ConsultaLiberada, type PessoaBusca, type Resposta,
} from '../../services/escalaAtendentesService';
import { Dialogo, TituloTela } from '../prazos-upjs/pecas';
import { DialogoFicha } from './DialogoFicha';
import { dataBr, diaMes, hora, semana, type Escala, type Pessoa, type TipoEvento } from './escalaRegras';
import { aniversarioBr, dizerHome, fichaVazia, proximosAniversarios, type Ficha } from './fichaRegras';

interface Props {
  escala: Escala;
  onHorario: (pessoa: number, tipo: TipoEvento) => void;
  onMudou: (mensagem: string) => void;
  onVoltar: () => void;
}

const QuemConsulta: React.FC = () => {
  const [liberados, setLiberados] = useState<ConsultaLiberada[] | null>(null);
  const [termo, setTermo] = useState('');
  const [achados, setAchados] = useState<PessoaBusca[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null);
  const carregar = useCallback(async () => {
    const r = await listarConsultas();
    if (r) setLiberados(r);
    else setAviso({ erro: true, texto: 'Não foi possível carregar a lista de consulta.' });
  }, []);
  useEffect(() => void carregar(), [carregar]);
  useEffect(() => {
    let ativo = true;
    const t = window.setTimeout(() => {
      if (termo.trim().length < 3) return setAchados([]);
      void buscarPessoasEscala(termo).then((r) => ativo && setAchados(r ?? []));
    }, 250);
    return () => {
      ativo = false;
      window.clearTimeout(t);
    };
  }, [termo]);
  const executar = async (acao: Promise<Resposta>, texto: string) => {
    setOcupado(true);
    const r = await acao;
    if (r.sucesso) {
      setTermo('');
      await carregar();
    }
    setOcupado(false);
    setAviso(r.sucesso ? { erro: false, texto } : { erro: true, texto: r.erro ?? 'Não foi possível salvar.' });
  };
  return (
    <section className="es-cx">
      <h3>Quem pode consultar</h3>
      <p>Além dos Gestores. Vê a escala, o calendário e os gráficos, sem o motivo das ausências, e não altera nada.</p>
      {aviso && (
        <div className={`pu2-caixa ${aviso.erro ? 'pu2-caixa-erro' : 'pu2-caixa-sucesso'}`} role={aviso.erro ? 'alert' : 'status'} style={{ marginBottom: 10 }}>
          {aviso.texto}
        </div>
      )}
      {liberados?.map((c) => (
        <div key={c.usuario_id} className="es-consulta">
          <span>
            <strong>{c.nome}</strong> <small>desde {dataBr(c.desde)}</small>
          </span>
          <button type="button" className="pz-botao-leve" disabled={ocupado} aria-label={`Encerrar a consulta de ${c.nome}`} onClick={() => void executar(encerrarConsulta(c.usuario_id), `${c.nome} não consulta mais a escala.`)}>
            Encerrar
          </button>
        </div>
      ))}
      <input className="pu2-entrada" autoComplete="off" aria-label="Pessoa para liberar" placeholder="Para liberar alguém, digite o nome ou o e-mail" value={termo} onChange={(e) => setTermo(e.target.value)} />
      {termo.trim().length >= 3 && (
        <ul className="pz-achados" aria-label="Pessoas encontradas">
          {achados.map((a) => (
            <li key={a.usuario_id}>
              <button type="button" disabled={ocupado} aria-label={`Liberar ${a.nome}`} onClick={() => void executar(liberarConsulta(a.usuario_id), `${a.nome} já pode consultar a escala.`)}>
                <strong>{a.nome}</strong>
                <small>{a.email}</small>
              </button>
            </li>
          ))}
          {achados.length === 0 && <li className="pu2-ajuda">Ninguém encontrado.</li>}
        </ul>
      )}
    </section>
  );
};

export const TelaEquipe: React.FC<Props> = ({ escala, onHorario, onMudou, onVoltar }) => {
  const { dados } = escala;
  const { hoje } = dados;
  const [equipe, setEquipe] = useState(dados.equipe ?? '');
  const [minimo, setMinimo] = useState(dados.minimo === null ? '' : String(dados.minimo));
  const [mudar, setMudar] = useState<Pessoa | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  /** Nulo = ainda carregando. */
  const [fichas, setFichas] = useState<Ficha[] | null>(null);
  const [falhouFichas, setFalhouFichas] = useState(false);
  const [editar, setEditar] = useState<Pessoa | null>(null);
  const carregarFichas = useCallback(async () => {
    const r = await listarFichas();
    setFalhouFichas(!r);
    if (r) setFichas(r);
  }, []);
  // Recarrega também quando a equipe muda.
  useEffect(() => void carregarFichas(), [carregarFichas, dados.pessoas]);
  const ficha = (id: number) => fichas?.find((f) => f.pessoa === id) ?? fichaVazia(id);
  const aniversarios = proximosAniversarios((fichas ?? []).filter((f) => dados.pessoas.some((p) => p.id === f.pessoa && p.naEquipe)), hoje);
  const resumo = (f: Ficha) => [f.matricula && `Matrícula ${f.matricula}`, f.origem, dizerHome(f.home), f.aniversario && `Aniversário: ${aniversarioBr(f.aniversario).slice(0, 5)}`].filter(Boolean).join(' · ');
  const mudou = equipe !== (dados.equipe ?? '') || minimo !== (dados.minimo === null ? '' : String(dados.minimo));

  const executar = async (acao: Promise<Resposta>, mensagem: string) => {
    setOcupado(true);
    setErro(null);
    const r = await acao;
    setOcupado(false);
    if (!r.sucesso) return setErro(r.erro ?? 'Não foi possível salvar.');
    setMudar(null);
    onMudou(mensagem);
  };
  const contaHoje = !!mudar && escala.conta(mudar, hoje);
  const decidir = (sempre: boolean) =>
    mudar && void executar(contarPessoa(mudar.id, !contaHoje, sempre), `${mudar.nome} ${contaHoje ? 'não conta mais' : 'voltou a contar'} na escala${sempre ? ', inclusive nos dias passados' : ''}.`);

  const botaoDados = (p: Pessoa) => (
    <button type="button" className="pz-botao-leve" disabled={!fichas} aria-label={`Dados de ${p.nome}`} onClick={() => setEditar(p)}>
      Dados
    </button>
  );

  return (
    <div className="es-tela">
      <TituloTela icone="designacoes" onVoltar={onVoltar}>
        Equipe e horários
      </TituloTela>
      {erro && !mudar && (
        <div className="pu2-caixa pu2-caixa-erro" role="alert" style={{ marginBottom: 14 }}>
          {erro}
        </div>
      )}
      <section className="es-cx">
        <h3>Equipe e mínimo de Atendentes</h3>
        <p>O mínimo é opcional: o aplicativo avisa quando algum horário entre 11h e 17h ficar abaixo dele, mas nunca impede de salvar.</p>
        <div className="es-campos">
          <label>
            Equipe
            <select className="pu2-selecao" value={equipe} onChange={(e) => setEquipe(e.target.value)}>
              <option value="">Selecione…</option>
              {dados.equipes.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome}
                </option>
              ))}
            </select>
          </label>
          <label>
            Mínimo
            <input className="pu2-entrada" style={{ width: 130 }} inputMode="numeric" placeholder="Não usar" value={minimo} onChange={(e) => setMinimo(e.target.value.replace(/\D/g, '').slice(0, 3))} />
          </label>
          <button type="button" className="pu2-botao pu2-botao-primario" disabled={!mudou || !equipe || ocupado} onClick={() => void executar(configurarEscala(equipe, minimo ? +minimo : null), 'Equipe e mínimo salvos.')}>
            Salvar
          </button>
        </div>
      </section>
      {aniversarios.length > 0 && (
        <section className="es-cx">
          <h3>Próximos aniversários</h3>
          <ul className="es-aniversarios">
            {aniversarios.map((a) => (
              <li key={a.pessoa}>
                <strong>{a.dia === hoje ? 'Hoje' : `${diaMes(a.dia)}, ${semana(a.dia).toLowerCase()}`}</strong>: {dados.pessoas.find((p) => p.id === a.pessoa)?.nome}
              </li>
            ))}
          </ul>
        </section>
      )}
      {falhouFichas && (
        <div className="pu2-caixa pu2-caixa-erro" role="alert" style={{ marginBottom: 14 }}>
          Não foi possível carregar matrícula, origem, home office e aniversário.
        </div>
      )}
      <section className="es-cx es-rol">
        <h3>Pessoas</h3>
        <p>Os nomes vêm do cadastro da equipe no Boss Only. Desmarque quem não atende. Matrícula, origem, home office e aniversário só aparecem para o Gestor.</p>
        <table className="es-tab es-fichas">
          <thead>
            <tr>
              <th>Conta</th>
              <th>Pessoa</th>
              <th>Expediente</th>
              <th>Almoço</th>
              <th aria-label="Mudar horário" />
            </tr>
          </thead>
          <tbody>
            {dados.pessoas
              .filter((p) => p.naEquipe)
              .map((p) => {
                const conta = escala.conta(p, hoje);
                const j = escala.jornada(p.id, hoje);
                return (
                  <tr key={p.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${p.nome} conta na escala`}
                        checked={conta}
                        onChange={() => {
                          setErro(null);
                          setMudar(p);
                        }}
                      />
                    </td>
                    <td>
                      {p.nome}
                      {resumo(ficha(p.id)) && <small className="es-dados">{resumo(ficha(p.id))}</small>}
                    </td>
                    {conta ? (
                      <>
                        <td>{j.exp ? `${hora(j.exp[0])} às ${hora(j.exp[1])}` : <strong>Não informado</strong>}</td>
                        <td>{j.almoco ? `${hora(j.almoco[0])} às ${hora(j.almoco[1])}` : j.exp ? 'Sem intervalo' : '–'}</td>
                        <td className="n">
                          {botaoDados(p)}
                          <button type="button" className="pz-botao-leve" aria-label={`Mudar o expediente de ${p.nome}`} onClick={() => onHorario(p.id, 'expediente')}>
                            Expediente
                          </button>
                          <button type="button" className="pz-botao-leve" aria-label={`Mudar o almoço de ${p.nome}`} onClick={() => onHorario(p.id, 'almoco')}>
                            Almoço
                          </button>
                        </td>
                      </>
                    ) : (
                      <>
                        <td colSpan={2}>Não conta na escala</td>
                        <td className="n">{botaoDados(p)}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            {!dados.pessoas.some((p) => p.naEquipe) && (
              <tr>
                <td colSpan={5}>{dados.equipe ? 'Nenhuma pessoa ativa nesta equipe.' : 'Escolha a equipe acima e salve.'}</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      <QuemConsulta />
      {editar && (
        <DialogoFicha
          key={editar.id}
          nome={editar.nome}
          ficha={ficha(editar.id)}
          origens={(fichas ?? []).flatMap((f) => f.origem ?? [])}
          onFechar={() => setEditar(null)}
          onSalvo={() => {
            setEditar(null);
            void carregarFichas();
            onMudou(`Dados de ${editar.nome} salvos.`);
          }}
        />
      )}
      {mudar && (
        <Dialogo titulo={contaHoje ? `Tirar ${mudar.nome} da contagem?` : `Voltar a contar ${mudar.nome}?`} ocupado={ocupado} onFechar={() => setMudar(null)}>
          <p>{contaHoje ? 'Escolha desde quando a pessoa deixa de contar. Os eventos dela continuam guardados.' : 'Escolha desde quando a pessoa volta a contar.'}</p>
          {erro && (
            <p className="es-erro" role="alert">
              {erro}
            </p>
          )}
          <div className="es-escolhas">
            <button type="button" className="pu2-botao pu2-botao-primario" disabled={ocupado} onClick={() => decidir(false)}>
              A partir de hoje
            </button>
            <small>Os dias passados não mudam.</small>
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={ocupado} onClick={() => decidir(true)}>
              {contaHoje ? 'Desde sempre: não é Atendente' : 'Desde sempre: foi engano'}
            </button>
            <small>Corrige também os dias passados.</small>
            <button type="button" className="pz-botao-leve" disabled={ocupado} onClick={() => setMudar(null)}>
              Cancelar
            </button>
          </div>
        </Dialogo>
      )}
    </div>
  );
};
