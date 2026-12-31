/** O mês, com quantos trabalham em cada dia. */
import React, { useState } from 'react';
import { TituloTela } from '../prazos-upjs/pecas';
import { AUSENCIAS, DIAS_SEMANA, diaSemana, entre, nomeMes, nomeTipo, somar, somarMes, ultimoDia, type Escala } from './escalaRegras';
import { Etiqueta } from './pecasEscala';

export const TelaCalendario: React.FC<{ escala: Escala; dia: string; onDia: (dia: string) => void; onVoltar: () => void }> = ({ escala, dia, onDia, onVoltar }) => {
  const { hoje, minimo, desde } = escala.dados;
  const [mes, setMes] = useState(dia.slice(0, 7));
  const primeiro = `${mes}-01`;
  const ultimo = ultimoDia(mes);
  // De segunda a sexta, a partir da segunda-feira da primeira semana com dia útil.
  const comeco = diaSemana(primeiro) === 6 ? somar(primeiro, 2) : somar(primeiro, 1 - diaSemana(primeiro));
  const dias = entre(comeco, ultimo).filter((d) => diaSemana(d) % 6 !== 0);

  return (
    <div className="es-tela">
      <TituloTela icone="calendario" onVoltar={onVoltar}>
        Calendário
      </TituloTela>
      <div className="es-nav">
        <b>{nomeMes(mes)}</b>
        <button type="button" className="pz-botao-leve" disabled={mes <= desde.slice(0, 7)} onClick={() => setMes(somarMes(mes, -1))}>
          ‹ Mês anterior
        </button>
        <button type="button" className="pz-botao-leve" onClick={() => setMes(hoje.slice(0, 7))}>
          Mês atual
        </button>
        <button type="button" className="pz-botao-leve" onClick={() => setMes(somarMes(mes, 1))}>
          Próximo mês ›
        </button>
      </div>
      <p className="pu2-ajuda" style={{ marginBottom: 10 }}>
        O número mostra quantos trabalham no dia. Clique em um dia para abrir.
        {minimo ? ` Em vermelho: algum horário entre 11h e 17h fica abaixo do mínimo de ${minimo}.` : ''}
      </p>
      <div className="es-cal">
        {DIAS_SEMANA.slice(1, 6).map((s) => (
          <div key={s} className="cab" aria-hidden="true">
            {s}
          </div>
        ))}
        {dias.map((d) => {
          if (d < primeiro) return <div key={d} className="vazio outro" />;
          const parado = escala.parado(d);
          if (parado) {
            return (
              <div key={d} className="vazio">
                <div className="topo">{+d.slice(8)}</div>
                {parado}
              </div>
            );
          }
          const x = escala.dia(d);
          const abaixo = escala.abaixo(d);
          return (
            <button type="button" key={d} className={`${d === hoje ? 'hoje ' : ''}${abaixo ? 'baixo' : ''}`} onClick={() => onDia(d)}>
              <span className="topo">
                <span>{+d.slice(8)}</span>
                {d === hoje && <span>Hoje</span>}
              </span>
              <span className="disp">
                {x.trabalham} <small>de {x.linhas.length}</small>
              </span>
              {abaixo && <em>Abaixo do mínimo</em>}
              {AUSENCIAS.map(
                (t) =>
                  x.situacoes[t] && (
                    <Etiqueta key={t} tipo={t}>
                      {nomeTipo(t)}: {x.situacoes[t]}
                    </Etiqueta>
                  ),
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
