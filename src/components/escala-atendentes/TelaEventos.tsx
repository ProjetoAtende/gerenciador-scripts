/** Lista dos eventos lançados, para alterar ou excluir. */
import React, { useState } from 'react';
import { excluirEvento } from '../../services/escalaAtendentesService';
import { IconePrazos } from '../prazos-upjs/IconePrazos';
import { Dialogo, TituloTela } from '../prazos-upjs/pecas';
import { dizerPeriodo, ehHorario, nomeTipo, TIPOS, type Escala, type Evento } from './escalaRegras';
import { Etiqueta } from './pecasEscala';

const PAGINA = 100;
interface Props {
  escala: Escala;
  onNovo: () => void;
  onAlterar: (e: Evento) => void;
  onExcluido: (mensagem: string) => void;
  onVoltar: () => void;
}
export const TelaEventos: React.FC<Props> = ({ escala, onNovo, onAlterar, onExcluido, onVoltar }) => {
  const { hoje, pessoas } = escala.dados;
  const [quando, setQuando] = useState<'atuais' | 'passados' | 'todos'>('atuais');
  const [tipo, setTipo] = useState('ausencias');
  const [pessoa, setPessoa] = useState('');
  const [limite, setLimite] = useState(PAGINA);
  const [excluir, setExcluir] = useState<Evento | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const nomes = new Map(pessoas.map((p) => [p.id, p.nome]));
  const nome = (id: number) => nomes.get(id) ?? '';

  const lista = escala.eventos
    .filter(
      (e) =>
        (tipo === '' || (tipo === 'ausencias' ? !ehHorario(e.tipo) : e.tipo === tipo)) &&
        (!pessoa || e.pessoa === +pessoa) &&
        (quando === 'todos' || (e.fim === null || e.fim >= hoje) === (quando === 'atuais')),
    )
    .sort((a, b) => (quando === 'atuais' ? a.ini.localeCompare(b.ini) : b.ini.localeCompare(a.ini)) || nome(a.pessoa).localeCompare(nome(b.pessoa), 'pt-BR'));

  const confirmar = async () => {
    if (!excluir) return;
    setOcupado(true);
    setErro(null);
    const r = await excluirEvento(excluir.id);
    setOcupado(false);
    if (!r.sucesso) return setErro(r.erro ?? 'Não foi possível excluir.');
    const mensagem = `${nomeTipo(excluir.tipo)} de ${nome(excluir.pessoa)} excluído(a).`;
    setExcluir(null);
    onExcluido(mensagem);
  };

  return (
    <div className="es-tela">
      <TituloTela
        icone="notas"
        onVoltar={onVoltar}
        acoes={
          <button type="button" className="pu2-botao pu2-botao-primario" onClick={onNovo}>
            <IconePrazos nome="mais" tamanho={16} />
            Lançar evento
          </button>
        }
      >
        Eventos lançados
      </TituloTela>
      <div className="es-nav">
        <select className="pu2-selecao es-mostrar" aria-label="Período" value={quando} onChange={(e) => setQuando(e.target.value as typeof quando)}>
          <option value="atuais">Atuais e futuros</option>
          <option value="passados">Passados</option>
          <option value="todos">Todos os períodos</option>
        </select>
        <select className="pu2-selecao es-mostrar" aria-label="Evento" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="ausencias">Todas as ausências</option>
          <option value="">Ausências e horários</option>
          {TIPOS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
            </option>
          ))}
        </select>
        <select className="pu2-selecao es-mostrar" aria-label="Pessoa" value={pessoa} onChange={(e) => setPessoa(e.target.value)}>
          <option value="">Toda a equipe</option>
          {pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      </div>
      <section className="es-cx es-rol">
        <table className="es-tab es-fichas">
          <thead>
            <tr>
              <th>Pessoa</th>
              <th>Evento</th>
              <th>Período</th>
              <th aria-label="Ações" />
            </tr>
          </thead>
          <tbody>
            {lista.slice(0, limite).map((e) => (
              <tr key={e.id}>
                <td>{nome(e.pessoa)}</td>
                <td>
                  <Etiqueta tipo={e.tipo} />
                </td>
                <td>{dizerPeriodo(e)}</td>
                <td className="n">
                  <button type="button" className="pz-botao-leve" aria-label={`Alterar ${nomeTipo(e.tipo)} de ${nome(e.pessoa)}`} onClick={() => onAlterar(e)}>
                    Alterar
                  </button>
                  <button type="button" className="pz-botao-leve" aria-label={`Excluir ${nomeTipo(e.tipo)} de ${nome(e.pessoa)}`} onClick={() => setExcluir(e)}>
                    Excluir
                  </button>
                </td>
              </tr>
            ))}
            {lista.length === 0 && (
              <tr>
                <td colSpan={4}>Nenhum evento com estes filtros.</td>
              </tr>
            )}
          </tbody>
        </table>
        {lista.length > limite && (
          <button type="button" className="pz-botao-leve" style={{ marginTop: 10 }} onClick={() => setLimite(limite + PAGINA)}>
            Mostrar mais ({lista.length - limite})
          </button>
        )}
      </section>
      {excluir && (
        <Dialogo titulo="Excluir este evento?" ocupado={ocupado} onFechar={() => setExcluir(null)}>
          <p>
            <strong>{nomeTipo(excluir.tipo)}</strong> de <strong>{nome(excluir.pessoa)}</strong>: {dizerPeriodo(excluir)}.
          </p>
          <p>
            {ehHorario(excluir.tipo) && excluir.ini < hoje ? 'Os dias passados também mudam. Se o horário só mudou agora, cancele e lance o novo horário. ' : ''}
            A exclusão fica registrada no Histórico.
          </p>
          {erro && (
            <p className="es-erro" role="alert">
              {erro}
            </p>
          )}
          <div className="pu2-acoes">
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={ocupado} onClick={() => setExcluir(null)}>
              Cancelar
            </button>
            <button type="button" className="pu2-botao pu2-botao-primario" disabled={ocupado} onClick={() => void confirmar()}>
              Excluir
            </button>
          </div>
        </Dialogo>
      )}
    </div>
  );
};
