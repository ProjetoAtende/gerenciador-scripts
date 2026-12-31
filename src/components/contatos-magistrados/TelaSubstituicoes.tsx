/** Substituições: calendário das próximas semanas e listas por situação. */
import React, { useState } from 'react';
import { encerrarSubstituicao } from '../../services/contatosMagistradosService';
import { IconePrazos } from '../prazos-upjs/IconePrazos';
import { Dialogo, TituloTela } from '../prazos-upjs/pecas';
import { comTratamento, dataBr, diaDaSemana, diasEntre, nomes, nomeVaga, nomeVara, periodo, situacao, somarDias, titularNoDia, type Cadastro, type Situacao, type Substituicao } from './contatosRegras';
import { Erro, Opcoes } from './pecasContatos';

const SEMANAS = 8;
const DIAS_JANELA = SEMANAS * 7;
const ROTULO: Record<Situacao, string> = { vigor: 'Em vigor', programada: 'Programadas', encerrada: 'Encerradas' };

const Calendario: React.FC<{ lista: Substituicao[]; hoje: string; onVara: (n: number) => void }> = ({ lista, hoje, onVara }) => {
  // Começa na segunda-feira da semana passada.
  const inicio = somarDias(hoje, -((diaDaSemana(hoje) + 6) % 7) - 7);
  const ultimo = somarDias(inicio, DIAS_JANELA - 1);
  const posicao = (d: string) => (Math.max(0, Math.min(DIAS_JANELA, diasEntre(inicio, d))) / DIAS_JANELA) * 100;
  const visiveis = lista.filter((s) => s.inicio <= ultimo && (!s.fim || s.fim >= inicio));
  return (
    <section className="pu2-bloco ct-gantt" aria-label="Calendário das próximas semanas">
      <div className="ct-g-cab" aria-hidden="true">
        <span />
        <div>
          {Array.from({ length: SEMANAS }, (_, i) => (
            <small key={i}>{dataBr(somarDias(inicio, i * 7)).slice(0, 5)}</small>
          ))}
        </div>
      </div>
      <div className="ct-g-corpo">
        {visiveis.map((s) => {
          const esquerda = posicao(s.inicio);
          const direita = s.fim ? posicao(somarDias(s.fim, 1)) : 100;
          return (
            <div key={s.id} className="ct-g-lin">
              <button type="button" onClick={() => onVara(s.vara)}>
                {s.vara}.ª, {nomeVaga(s.vaga)}
              </button>
              <div className="ct-g-faixa">
                <span className={`ct-g-barra ${situacao(s, hoje)}`} style={{ left: `${esquerda}%`, width: `${direita - esquerda}%` }} title={`${nomes(s.lista)}, ${periodo(s.inicio, s.fim)}`}>
                  <b>{s.lista.length > 1 ? `${s.lista.length} substitutos` : s.lista[0]?.nome}</b>
                </span>
                <i className="ct-g-hoje" style={{ left: `${((diasEntre(inicio, hoje) + 0.5) / DIAS_JANELA) * 100}%` }} />
              </div>
            </div>
          );
        })}
        {!visiveis.length && <p className="pu2-ajuda">Nenhuma substituição nestas semanas.</p>}
      </div>
      <p className="pu2-ajuda ct-g-leg">
        <span>
          <i className="vigor" />
          Em vigor
        </span>
        <span>
          <i className="programada" />
          Programada
        </span>
        <span>
          <i className="encerrada" />
          Encerrada
        </span>
        <span>
          <i className="hoje" />
          Hoje, {dataBr(hoje)}
        </span>
      </p>
    </section>
  );
};

interface Props {
  cadastro: Cadastro;
  hoje: string;
  onNova: () => void;
  onAlterar: (s: Substituicao) => void;
  onEncerrada: (mensagem: string) => void;
  onVara: (n: number) => void;
  onVoltar: () => void;
}
export const TelaSubstituicoes: React.FC<Props> = ({ cadastro, hoje, onNova, onAlterar, onEncerrada, onVara, onVoltar }) => {
  const [aba, setAba] = useState<Situacao>('vigor');
  const [encerrar, setEncerrar] = useState<Substituicao | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const lista = [...cadastro.substituicoes].sort((a, b) => a.vara - b.vara || a.vaga.localeCompare(b.vaga) || a.inicio.localeCompare(b.inicio));
  const daAba = lista.filter((s) => situacao(s, hoje) === aba);
  if (aba === 'encerrada') daAba.sort((a, b) => b.fim.localeCompare(a.fim));
  /** Começou antes de hoje: termina ontem. Senão, é cancelada. */
  const termina = encerrar ? encerrar.inicio < hoje : false;

  const confirmar = async () => {
    if (!encerrar) return;
    setOcupado(true);
    setErro(null);
    const r = await encerrarSubstituicao(encerrar.id);
    setOcupado(false);
    if (!r.sucesso) return setErro(r.erro ?? 'Não foi possível salvar.');
    setEncerrar(null);
    onEncerrada(termina ? 'Substituição encerrada.' : 'Substituição cancelada.');
  };

  return (
    <div className="ct-tela">
      <TituloTela
        icone="calendario"
        onVoltar={onVoltar}
        acoes={
          <button type="button" className="pu2-botao pu2-botao-primario" onClick={onNova}>
            <IconePrazos nome="nova" tamanho={17} />
            Programar substituição
          </button>
        }
      >
        Substituições
      </TituloTela>
      <Calendario lista={lista} hoje={hoje} onVara={onVara} />
      <Opcoes classe="ct-abas" rotulo="Situação" valor={aba} onMudar={setAba} opcoes={(Object.keys(ROTULO) as Situacao[]).map((k) => [k, `${ROTULO[k]} (${lista.filter((s) => situacao(s, hoje) === k).length})`])} />
      {daAba.map((s) => {
        const t = titularNoDia(cadastro, s.vara, s.vaga, s.inicio);
        return (
          <article key={s.id} className="pu2-bloco ct-sub" aria-label={`${nomeVara(s.vara)}, ${nomeVaga(s.vaga)}`}>
            <div>
              <b className="ct-sub-v">
                {nomeVara(s.vara)}, {nomeVaga(s.vaga)}
              </b>
              {s.lista.map((x, i) => (
                <div key={i}>
                  {comTratamento(x)}
                  {x.crit && <small> ({x.crit})</small>}
                </div>
              ))}
              <small>
                {t && `No lugar de ${comTratamento(t)}. `}
                {s.por && `Incluída por ${s.por}.`}
              </small>
            </div>
            <div className="ct-sub-p">
              <b>{dataBr(s.inicio)}</b>
              <span>até</span>
              <b>{s.fim ? dataBr(s.fim) : 'sem data'}</b>
            </div>
            <div className="ct-sub-a">
              <button type="button" className="pz-botao-leve" onClick={() => onVara(s.vara)}>
                Ver a Vara
              </button>
              {aba !== 'encerrada' && (
                <>
                  <button type="button" className="pz-botao-leve" onClick={() => onAlterar(s)}>
                    <IconePrazos nome="lapis" tamanho={14} />
                    Alterar
                  </button>
                  <button
                    type="button"
                    className="pz-botao-leve"
                    onClick={() => {
                      setErro(null);
                      setEncerrar(s);
                    }}
                  >
                    {aba === 'vigor' ? 'Encerrar' : 'Cancelar'}
                  </button>
                </>
              )}
            </div>
          </article>
        );
      })}
      {!daAba.length && <div className="pu2-vazio">Nenhuma substituição aqui.</div>}
      {encerrar && (
        <Dialogo titulo={termina ? 'Encerrar a substituição?' : 'Cancelar a substituição?'} ocupado={ocupado} onFechar={() => setEncerrar(null)}>
          <p>
            {nomeVara(encerrar.vara)}, {nomeVaga(encerrar.vaga)}: {nomes(encerrar.lista)}. {situacao(encerrar, hoje) === 'vigor' ? 'O titular volta a aparecer agora.' : 'Ela não entrará em vigor.'} O registro continua no Histórico.
          </p>
          <Erro texto={erro} />
          <div className="pu2-acoes">
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={ocupado} onClick={() => setEncerrar(null)}>
              Voltar
            </button>
            <button type="button" className="pu2-botao pu2-botao-primario" disabled={ocupado} onClick={() => void confirmar()}>
              Confirmar
            </button>
          </div>
        </Dialogo>
      )}
    </div>
  );
};
