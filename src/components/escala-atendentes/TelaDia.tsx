/** Tela inicial: quem trabalha no dia e quantos estão disponíveis em cada horário. */
import React, { useState } from 'react';
import { IconePrazos } from '../prazos-upjs/IconePrazos';
import { AUSENCIAS, corTipo, COR_AUSENTE, dataBr, diaMes, ehData, hora, livre, nomeTipo, semana, type Escala, type Jornada, type TipoRecebido } from './escalaRegras';
import { Barras, Etiqueta, Legenda } from './pecasEscala';

interface Props {
  escala: Escala;
  dia: string;
  onDia: (dia: string) => void;
  /** Só para o Gestor. */
  onLancar?: (pessoa: number | null) => void;
  onEquipe?: () => void;
  onAtendimentos?: () => void;
}
const Numero: React.FC<{ rotulo: React.ReactNode; valor: number | string; junto?: string; nota: string }> = ({ rotulo, valor, junto, nota }) => (
  <div className="es-num">
    <span>{rotulo}</span>
    <b>
      {valor} {junto && <small>{junto}</small>}
    </b>
    <p>{nota}</p>
  </div>
);
const HACHURA = 'repeating-linear-gradient(45deg,var(--es-alm) 0 2px,var(--es-fundo) 2px 5px)';

function situacao(j: Jornada, dia: string): React.ReactNode {
  if (j.fora) {
    if (j.fora.tipo === 'ausente') return 'Ausente';
    return (
      <Etiqueta tipo={j.fora.tipo}>
        {nomeTipo(j.fora.tipo)}
        {j.fora.fim && j.fora.fim > dia ? ` até ${diaMes(j.fora.fim)}` : ''}
      </Etiqueta>
    );
  }
  const parte = j.partes[0];
  if (parte) {
    if (parte.evento.tipo === 'ausente') return 'Ausente em parte do dia';
    if (j.partes.length > 1) return <Etiqueta tipo={parte.evento.tipo}>{[...new Set(j.partes.map((p) => (p.evento.tipo === 'consulta' ? 'Consulta' : 'Atraso')))].join(' e ')}</Etiqueta>;
    return (
      <Etiqueta tipo={parte.evento.tipo}>
        {parte.evento.tipo === 'atraso' ? `Atraso: chegou às ${hora(parte.evento.h2 ?? 0)}` : `Consulta: ${hora(parte.evento.h1 ?? 0)} a ${hora(parte.evento.h2 ?? 0)}`}
      </Etiqueta>
    );
  }
  return j.exp ? `${hora(j.exp[0])} às ${hora(j.exp[1])}` : 'Horário não informado';
}

export const TelaDia: React.FC<Props> = ({ escala, dia, onDia, onLancar, onEquipe, onAtendimentos }) => {
  const { hoje, minimo, atendimentos } = escala.dados;
  const [m, setM] = useState(() => {
    const agora = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date());
    const meia = Math.floor((+agora.slice(0, 2) * 60 + +agora.slice(3)) / 30) * 30;
    return escala.faixas.includes(meia) ? meia : 660;
  });
  const [mostrar, setMostrar] = useState<'todos' | 'agora' | 'ausentes'>('todos');
  const parado = escala.parado(dia);
  const x = escala.dia(dia);
  const total = x.linhas.length;
  const i = Math.max(0, escala.faixas.indexOf(m));
  const gestor = !!onLancar;
  const comHorario = x.linhas.some(({ j }) => j.exp);
  const abaixo = escala.abaixo(dia);
  const pos = (v: number) => `${((v - escala.de) / (escala.ate - escala.de)) * 100}%`;
  const faixa = (a: number, b: number) => ({ left: pos(a), width: `${(Math.max(0, b - a) / (escala.ate - escala.de)) * 100}%` });
  const temAusencia = (j: Jornada) => !!j.fora || j.partes.length > 0;
  const linhas = x.linhas
    .filter(({ j }) => mostrar === 'todos' || (mostrar === 'agora' ? livre(j, m) : temAusencia(j)))
    .sort((a, b) => Number(!!a.j.fora) - Number(!!b.j.fora) || (a.j.exp?.[0] ?? 9999) - (b.j.exp?.[0] ?? 9999) || a.pessoa.nome.localeCompare(b.pessoa.nome, 'pt-BR'));
  const inteiros = (['ferias', 'licenca', 'falta'] as TipoRecebido[]).map((t) => [t, x.linhas.filter(({ j }) => j.fora?.tipo === t).length] as const).filter(([, n]) => n);
  const feitos = atendimentos[dia];
  const horasEixo = escala.faixas.filter((v) => (v - escala.de) % 120 === 0).concat((escala.ate - escala.de) % 120 === 0 ? [escala.ate] : []);

  return (
    <div className="es-tela">
      <div className="pu2-titulo-tela">
        <h2>
          <IconePrazos nome="calendario" tamanho="0.9em" />
          <span>Escala do dia</span>
        </h2>
        {onLancar && (
          <button type="button" className="pu2-botao pu2-botao-primario" onClick={() => onLancar(null)}>
            <IconePrazos nome="mais" tamanho={16} />
            Lançar evento
          </button>
        )}
      </div>
      <div className="es-nav">
        <b>
          {semana(dia)}, {dataBr(dia)}
          {dia === hoje ? ' (hoje)' : ''}
        </b>
        <button type="button" className="pz-botao-leve" onClick={() => onDia(escala.proximo(dia, -1))}>
          ‹ Anterior
        </button>
        <button type="button" className="pz-botao-leve" onClick={() => onDia(hoje)}>
          Hoje
        </button>
        <button type="button" className="pz-botao-leve" onClick={() => onDia(escala.proximo(dia, 1))}>
          Próximo ›
        </button>
        <input className="pu2-entrada" type="date" aria-label="Escolher o dia" min={escala.dados.desde} value={dia} onChange={(e) => ehData(e.target.value) && onDia(e.target.value)} />
      </div>

      {parado ? (
        <div className="pu2-caixa pu2-caixa-aviso">
          <strong>Sem expediente:</strong> {parado}.
        </div>
      ) : total === 0 ? (
        <div className="pu2-caixa pu2-caixa-aviso">
          Ninguém conta na escala neste dia.{' '}
          {onEquipe && (
            <button type="button" className="pz-botao-leve" onClick={onEquipe}>
              Ver Equipe e horários
            </button>
          )}
        </div>
      ) : (
        <>
          {x.semHorario > 0 && (
            <div className="pu2-caixa pu2-caixa-aviso" style={{ marginBottom: 14 }}>
              <strong>{x.semHorario === 1 ? '1 pessoa está sem horário' : `${x.semHorario} pessoas estão sem horário`}</strong> e não {x.semHorario === 1 ? 'entra' : 'entram'} na conta por horário.{' '}
              {onEquipe && (
                <button type="button" className="pz-botao-leve" onClick={onEquipe}>
                  Informar horários
                </button>
              )}
            </div>
          )}
          <div className="es-nums">
            <Numero rotulo="Trabalham neste dia" valor={x.trabalham} junto={`de ${total}`} nota="Inclui quem falta só em parte do dia" />
            <Numero
              rotulo={
                <>
                  Disponíveis às{' '}
                  <select className="pu2-selecao" aria-label="Horário" value={escala.faixas[i]} onChange={(e) => setM(+e.target.value)}>
                    {escala.faixas.map((v) => (
                      <option key={v} value={v}>
                        {hora(v)}
                      </option>
                    ))}
                  </select>
                </>
              }
              valor={x.porHora[i]}
              junto={x.porHora[i] === 1 ? 'Atendente' : 'Atendentes'}
              nota="Sem quem está no almoço ou ausente"
            />
            <Numero
              rotulo="Menor número, das 11h às 17h"
              valor={comHorario ? x.menor.n : '–'}
              junto={comHorario ? `às ${hora(x.menor.as)}` : undefined}
              nota={abaixo ? `Abaixo do mínimo de ${minimo}` : 'Horário mais apertado do dia'}
            />
            <Numero
              rotulo="Ausentes o dia todo"
              valor={total - x.trabalham}
              nota={gestor ? inteiros.map(([t, n]) => `${nomeTipo(t)}: ${n}`).join(' · ') || 'Ninguém' : 'O motivo só aparece para o Gestor'}
            />
          </div>

          <section className="es-cx">
            <h3>Disponíveis por horário</h3>
            <p>Contagem no início de cada meia hora. Clique em um horário para ver quem está disponível.</p>
            <Barras
              colunas={escala.faixas.map((v, k) => ({
                rotulo: v % 60 ? '' : hora(v),
                nome: `Das ${hora(v)} às ${hora(v + 30)}`,
                partes: [{ valor: x.porHora[k], cor: 'var(--pu2-vermelho)', nome: 'Disponíveis' }],
              }))}
              minimo={minimo}
              escolhida={i}
              onEscolher={(k) => {
                setM(escala.faixas[k]);
                setMostrar('agora');
              }}
              padrao={`Às ${hora(escala.faixas[i])}: ${x.porHora[i]} ${x.porHora[i] === 1 ? 'disponível' : 'disponíveis'}`}
              unidade=" disponíveis"
            />
          </section>

          <section className="es-cx">
            <h3>
              Equipe no dia
              <select className="pu2-selecao es-mostrar" aria-label="Mostrar" value={mostrar} onChange={(e) => setMostrar(e.target.value as typeof mostrar)}>
                <option value="todos">Todos ({total})</option>
                <option value="agora">
                  Disponíveis às {hora(escala.faixas[i])} ({x.porHora[i]})
                </option>
                <option value="ausentes">Com ausência ({x.linhas.filter(({ j }) => temAusencia(j)).length})</option>
              </select>
            </h3>
            <Legenda
              itens={[
                ['var(--es-exp)', 'Expediente'],
                [HACHURA, 'Almoço'],
                ...(gestor ? AUSENCIAS.map((t) => [corTipo(t), nomeTipo(t)] as [string, string]) : [[COR_AUSENTE, 'Ausente'] as [string, string]]),
              ]}
            />
            <div className="es-linha topo" aria-hidden="true">
              <b />
              <div className="es-horas">
                {horasEixo.map((h) => (
                  <span key={h} style={{ left: pos(h) }}>
                    {hora(h)}
                  </span>
                ))}
              </div>
              <em />
            </div>
            {linhas.map(({ pessoa, j }) => {
              const exp = j.exp ?? [escala.de, escala.ate];
              return (
                <div key={pessoa.id} className={`es-linha${j.fora ? ' fora' : ''}`}>
                  <b>
                    {onLancar ? (
                      <button type="button" className="es-nome" title="Lançar evento para esta pessoa" onClick={() => onLancar(pessoa.id)}>
                        {pessoa.nome}
                      </button>
                    ) : (
                      pessoa.nome
                    )}
                  </b>
                  <div className="es-pista" aria-hidden="true">
                    {j.fora ? (
                      <i style={{ ...faixa(exp[0], exp[1]), background: corTipo(j.fora.tipo) }} />
                    ) : (
                      <>
                        {j.exp && <i style={{ ...faixa(exp[0], exp[1]), background: 'var(--es-exp)' }} />}
                        {j.almoco && <i className="alm" style={faixa(j.almoco[0], j.almoco[1])} />}
                        {j.partes.map((p) => (
                          <i key={p.evento.id} style={{ ...faixa(p.de, p.ate), background: corTipo(p.evento.tipo) }} />
                        ))}
                      </>
                    )}
                    <u style={{ left: pos(escala.faixas[i]) }} />
                  </div>
                  <span>{situacao(j, dia)}</span>
                </div>
              );
            })}
            {linhas.length === 0 && <p>{mostrar === 'agora' ? 'Ninguém disponível neste horário.' : 'Nenhuma ausência neste dia.'}</p>}
          </section>

          <section className="es-cx">
            <h3>
              Atendimentos do dia
              {onAtendimentos && dia <= hoje && (
                <button type="button" className="pz-botao-leve" onClick={onAtendimentos}>
                  {feitos ? 'Corrigir' : 'Informar'}
                </button>
              )}
            </h3>
            {feitos ? (
              <span>
                Balcão Virtual: <b>{feitos[0]}</b> · Balcão Presencial: <b>{feitos[1]}</b> · Total: <b>{feitos[0] + feitos[1]}</b>
              </span>
            ) : (
              <span>{dia > hoje ? 'Podem ser informados a partir deste dia.' : 'Ainda não informados.'}</span>
            )}
          </section>
        </>
      )}
    </div>
  );
};
