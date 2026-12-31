/** Lançar ou alterar um evento, com o efeito na equipe antes de salvar. */
import React, { useEffect, useMemo, useState } from 'react';
import { lancarEvento } from '../../services/escalaAtendentesService';
import { TituloTela } from '../prazos-upjs/pecas';
import { conferir, criarEscala, diaMes, dizerPeriodo, ehHorario, nomeTipo, paraCampo, pedeFim, pedeHoras, semana, somar, TIPOS, type Escala, type Evento, type Formulario, type TipoEvento } from './escalaRegras';
import { lerRascunho, limparRascunho, salvarRascunho } from './escalaSessao';
import { Barras } from './pecasEscala';

interface Props {
  usuarioId: string;
  escala: Escala;
  /** Evento em alteração. */
  evento: Evento | null;
  /** Preenchimento inicial de um evento novo. */
  inicial: { pessoa: number | null; tipo: TipoEvento | null; dia: string };
  onSalvo: (mensagem: string) => void;
  onVoltar: () => void;
}
/** Dias mostrados no efeito: o bastante para férias e licenças comuns. */
const LIMITE_DIAS = 60;

export const TelaLancar: React.FC<Props> = ({ usuarioId, escala, evento, inicial, onSalvo, onVoltar }) => {
  const id = evento?.id ?? null;
  const vindoDeFora = inicial.pessoa !== null || inicial.tipo !== null;
  const [f, setF] = useState<Formulario>(() => {
    // Quem clicou em uma pessoa quer aquela pessoa, não o rascunho antigo.
    const guardado = vindoDeFora ? null : lerRascunho(usuarioId, id);
    if (guardado) return guardado;
    if (evento) return { pessoas: [evento.pessoa], tipo: evento.tipo as TipoEvento, ini: evento.ini, fim: evento.fim ?? '', h1: paraCampo(evento.h1), h2: paraCampo(evento.h2) };
    return { pessoas: inicial.pessoa !== null ? [inicial.pessoa] : [], tipo: inicial.tipo, ini: inicial.dia, fim: '', h1: '', h2: '' };
  });
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const mudar = (p: Partial<Formulario>) => {
    setF((a) => ({ ...a, ...p }));
    setErro(null);
  };
  useEffect(() => salvarRascunho(usuarioId, id, f), [usuarioId, id, f]);

  const { pessoas } = escala.dados;
  const nome = (p: number) => pessoas.find((x) => x.id === p)?.nome ?? 'Pessoa';
  const disponiveis = pessoas.filter((p) => p.naEquipe && escala.conta(p, escala.dados.hoje) && !f.pessoas.includes(p.id));
  const horario = !!f.tipo && ehHorario(f.tipo);
  const r = useMemo(() => conferir(f, escala, id), [f, escala, id]);

  const efeito = useMemo(() => {
    if (!('evento' in r)) return null;
    const { evento: novo } = r;
    const depois = criarEscala(escala.dados, { sem: id, novos: f.pessoas.map((pessoa) => ({ pessoa, ...novo })) });
    const todos = escala.uteis(novo.ini, novo.fim ?? somar(novo.ini, 13));
    const dias = todos.slice(0, LIMITE_DIAS);
    if (!dias.length || !dias.some((d) => depois.dia(d).linhas.some(({ j }) => j.exp))) return null;
    const antes = criarEscala(escala.dados, { sem: id, novos: [] });
    return { dias, cortado: todos.length > dias.length, antes, depois, abaixo: dias.filter((d) => depois.abaixo(d)).length };
  }, [r, escala, id, f.pessoas]);

  const salvar = async () => {
    if ('erro' in r) return setErro(r.erro);
    setOcupado(true);
    const resposta = await lancarEvento(id, f.pessoas, r.evento);
    setOcupado(false);
    if (!resposta.sucesso) return setErro(resposta.erro ?? 'Não foi possível salvar.');
    limparRascunho();
    const quem = f.pessoas.length > 3 ? `${f.pessoas.length} pessoas` : f.pessoas.map(nome).join(', ');
    onSalvo(`${nomeTipo(r.evento.tipo)} de ${quem}: ${dizerPeriodo(r.evento)}.`);
  };
  const voltar = () => {
    limparRascunho();
    onVoltar();
  };
  const primeiro = efeito?.dias[0];

  return (
    <div className="es-tela">
      <TituloTela icone={evento ? 'lapis' : 'mais'} onVoltar={voltar}>
        {evento ? 'Alterar evento' : 'Lançar evento'}
      </TituloTela>
      <section className="es-cx">
        <h3>1. Quem</h3>
        {evento ? (
          <p>
            <strong>{nome(evento.pessoa)}</strong>
          </p>
        ) : (
          <>
            <p>Pode escolher mais de uma pessoa, se o evento for igual para todas.</p>
            {f.pessoas.length > 0 && (
              <div className="es-chips">
                {f.pessoas.map((p) => (
                  <span key={p}>
                    {nome(p)}
                    <button type="button" aria-label={`Tirar ${nome(p)}`} onClick={() => mudar({ pessoas: f.pessoas.filter((x) => x !== p) })}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="es-junto">
              <select className="pu2-selecao" aria-label="Incluir pessoa" value="" onChange={(e) => e.target.value && mudar({ pessoas: [...f.pessoas, +e.target.value] })}>
                <option value="">{f.pessoas.length ? 'Incluir outra pessoa…' : 'Selecione a pessoa…'}</option>
                {disponiveis.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </select>
              {disponiveis.length > 0 && (
                <button type="button" className="pz-botao-leve" onClick={() => mudar({ pessoas: [...f.pessoas, ...disponiveis.map((p) => p.id)] })}>
                  Incluir toda a equipe
                </button>
              )}
              {f.pessoas.length > 1 && (
                <button type="button" className="pz-botao-leve" onClick={() => mudar({ pessoas: [] })}>
                  Limpar
                </button>
              )}
            </div>
          </>
        )}
      </section>
      <section className="es-cx">
        <h3>2. Evento</h3>
        <p>{TIPOS.find((t) => t.id === f.tipo)?.dica ?? 'Os cinco primeiros são ausências; os dois últimos mudam o horário da pessoa.'}</p>
        <div className="es-tipos">
          {TIPOS.map((t) => (
            <button type="button" key={t.id} aria-pressed={f.tipo === t.id} onClick={() => mudar({ tipo: t.id })}>
              <i style={{ background: t.cor }} />
              {t.nome}
            </button>
          ))}
        </div>
        {(f.tipo === 'licenca' || f.tipo === 'consulta') && (
          <p className="pu2-ajuda" style={{ marginTop: 10 }}>
            Por privacidade, não há campo para o motivo ou diagnóstico.
          </p>
        )}
      </section>
      {f.tipo && (
        <section className="es-cx">
          <h3>3. Quando</h3>
          <div className="es-campos">
            <label>
              {pedeFim(f.tipo) ? 'Início' : horario ? 'A partir de' : 'Dia'}
              <input className="pu2-entrada" type="date" value={f.ini} onChange={(e) => mudar({ ini: e.target.value })} />
            </label>
            {(pedeFim(f.tipo) || horario) && (
              <label>
                {horario ? 'Até (opcional)' : 'Término'}
                <input className="pu2-entrada" type="date" min={f.ini} value={f.fim} onChange={(e) => mudar({ fim: e.target.value })} />
              </label>
            )}
            {pedeHoras(f.tipo) && (
              <label>
                Das
                <input className="pu2-entrada" type="time" value={f.h1} onChange={(e) => mudar({ h1: e.target.value })} />
              </label>
            )}
            {(pedeHoras(f.tipo) || f.tipo === 'atraso') && (
              <label>
                {f.tipo === 'atraso' ? 'Chegou às' : 'Às'}
                <input className="pu2-entrada" type="time" value={f.h2} onChange={(e) => mudar({ h2: e.target.value })} />
              </label>
            )}
          </div>
          {horario && (
            <p className="pu2-ajuda" style={{ marginTop: 10 }}>
              Sem data final, vale até a próxima mudança. Com data final, depois dela volta o horário anterior.
            </p>
          )}
        </section>
      )}
      {efeito && primeiro && (
        <section className="es-cx">
          <h3>4. Efeito na equipe</h3>
          <p>
            Menor número de disponíveis entre 11h e 17h, já com este evento.
            {'evento' in r && r.evento.fim === null ? ' Mostra as próximas duas semanas.' : efeito.cortado ? ` Mostra os primeiros ${LIMITE_DIAS} dias.` : ''}
          </p>
          {efeito.abaixo > 0 && (
            <div className="pu2-caixa pu2-caixa-aviso" style={{ marginBottom: 10 }}>
              <strong>Atenção:</strong> em {efeito.abaixo === 1 ? '1 dia' : `${efeito.abaixo} dias`}, algum horário fica abaixo do mínimo de {escala.dados.minimo}. Você pode salvar mesmo assim.
            </div>
          )}
          <Barras
            altura={130}
            minimo={escala.dados.minimo}
            colunas={efeito.dias.map((d) => ({
              rotulo: diaMes(d),
              nome: `${semana(d)}, ${diaMes(d)}`,
              partes: [{ valor: efeito.depois.dia(d).menor.n, cor: 'var(--pu2-vermelho)', nome: 'Disponíveis' }],
            }))}
            padrao={`Em ${diaMes(primeiro)}, sem o evento: ${efeito.antes.dia(primeiro).menor.n}. Com o evento: ${efeito.depois.dia(primeiro).menor.n}.`}
            unidade=" disponíveis"
          />
        </section>
      )}
      {erro && (
        <p className="es-erro" role="alert">
          {erro}
        </p>
      )}
      <div className="pu2-acoes">
        <button type="button" className="pu2-botao pu2-botao-secundario" disabled={ocupado} onClick={voltar}>
          Cancelar
        </button>
        <button type="button" className="pu2-botao pu2-botao-primario" disabled={ocupado} onClick={() => void salvar()}>
          {ocupado ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </div>
  );
};
