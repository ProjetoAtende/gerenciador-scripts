/** Gráficos por período: quem trabalha, situações, horários e atendimentos. */
import React, { useMemo, useRef, useState } from 'react';
import { imprimirGraficos } from '../prazos-upjs/graficosSaida';
import { TituloTela } from '../prazos-upjs/pecas';
import { AUSENCIAS, corTipo, dataBr, diaMes, ehData, hora, media, nomeTipo, numero, semana, somar, somarMes, ultimoDia, type Escala } from './escalaRegras';
import { baixarEscalaExcel } from './escalaSaida';
import { Barras, Legenda } from './pecasEscala';

const MAX_DIAS = 366;
const DICA_DIA = 'Passe o mouse ou toque em um dia.';

export const TelaGraficos: React.FC<{ escala: Escala; onVoltar: () => void }> = ({ escala, onVoltar }) => {
  const { hoje, minimo, desde, atendimentos, papel } = escala.dados;
  const gestor = papel === 'gestor';
  const mes = hoje.slice(0, 7);
  const [a, setA] = useState(`${mes}-01`);
  const [b, setB] = useState(ultimoDia(mes));
  const [tabela, setTabela] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const relatorio = useRef<HTMLDivElement>(null);

  const erro = !ehData(a) || !ehData(b) || a > b ? 'O fim do período deve ser depois do início.' : b > somar(a, MAX_DIAS) ? 'Escolha um período de até um ano.' : a < desde ? `Os dados começam em ${dataBr(desde)}.` : null;
  const dias = useMemo(() => (erro ? [] : escala.uteis(a, b).filter((d) => escala.dia(d).linhas.length > 0)), [erro, escala, a, b]);
  const trabalham = dias.map((d) => escala.dia(d).trabalham);
  const menor = Math.min(...trabalham);
  const comAtend = dias.filter((d) => atendimentos[d]);
  const total = (d: string) => atendimentos[d][0] + atendimentos[d][1];
  const comHorario = dias.filter((d) => escala.dia(d).linhas.some(({ j }) => j.exp));
  const coluna = (d: string) => ({ rotulo: diaMes(d), nome: `${semana(d)}, ${dataBr(d)}` });
  const pronto = (x: string, y: string, rotulo: string) => (
    <button type="button" className={`pu2-est-mini${a === x && b === y ? ' ativo' : ''}`} aria-pressed={a === x && b === y} onClick={() => (setA(x), setB(y))}>
      {rotulo}
    </button>
  );
  const anterior = somarMes(mes, -1);

  return (
    <div className="es-tela">
      <TituloTela
        icone="estatisticas"
        onVoltar={onVoltar}
        acoes={
          <>
            <button
              type="button"
              className="pu2-botao pu2-botao-secundario"
              disabled={!dias.length}
              onClick={() => void baixarEscalaExcel(escala, dias).then(() => setAviso(null), () => setAviso('Não foi possível gerar a planilha. Tente de novo.'))}
            >
              Excel
            </button>
            <button
              type="button"
              className="pu2-botao pu2-botao-primario"
              disabled={!dias.length}
              onClick={() =>
                relatorio.current &&
                setAviso(imprimirGraficos(relatorio.current, 'Escala de Atendentes', 'escala') ? null : 'O navegador bloqueou a janela de impressão. Permita janelas pop-up para este site e tente de novo.')
              }
            >
              Imprimir / PDF
            </button>
          </>
        }
      >
        Gráficos
      </TituloTela>
      {aviso && (
        <div className="pu2-caixa pu2-caixa-erro" role="alert" style={{ marginBottom: 14 }}>
          {aviso}
        </div>
      )}
      <section className="es-cx">
        <div className="es-campos">
          <label>
            De
            <input className="pu2-entrada" type="date" value={a} onChange={(e) => setA(e.target.value)} />
          </label>
          <label>
            Até
            <input className="pu2-entrada" type="date" value={b} onChange={(e) => setB(e.target.value)} />
          </label>
          {pronto(`${anterior}-01`, ultimoDia(anterior), 'Mês passado')}
          {pronto(`${mes}-01`, ultimoDia(mes), 'Este mês')}
          {pronto(hoje, somar(hoje, 41), 'Próximas 6 semanas')}
          <button type="button" className="pz-botao-leve" onClick={() => setTabela(!tabela)}>
            {tabela ? 'Ver gráficos' : 'Ver em tabela'}
          </button>
        </div>
        {erro && (
          <p className="es-erro" role="alert">
            {erro}
          </p>
        )}
      </section>
      {!erro && !dias.length && <div className="pu2-caixa pu2-caixa-aviso">Nenhum dia com expediente e equipe neste período.</div>}
      {dias.length > 0 && (
        <div ref={relatorio}>
          <div className="gf-folha">
            <div className="gf-imp-cab">
              <strong>Escala de Atendentes · TJSP Atende</strong>
              <div>
                <span>
                  Período: {dataBr(a)} a {dataBr(b)}
                </span>
                <span>Impresso em {dataBr(hoje)}</span>
              </div>
            </div>
            {tabela ? (
              <section className="es-cx es-rol">
                <table className="es-tab">
                  <thead>
                    <tr>
                      <th>Dia</th>
                      <th className="n">Trabalham</th>
                      {gestor ? (
                        AUSENCIAS.map((t) => (
                          <th key={t} className="n">
                            {nomeTipo(t)}
                          </th>
                        ))
                      ) : (
                        <th className="n">Com ausência</th>
                      )}
                      <th className="n">Virtual</th>
                      <th className="n">Presencial</th>
                      <th className="n">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dias.map((d, i) => {
                      const s = escala.dia(d).situacoes;
                      return (
                        <tr key={d}>
                          <td>
                            {semana(d).slice(0, 3)}, {dataBr(d)}
                          </td>
                          <td className="n">{trabalham[i]}</td>
                          {gestor ? (
                            AUSENCIAS.map((t) => (
                              <td key={t} className="n">
                                {s[t] ?? '–'}
                              </td>
                            ))
                          ) : (
                            <td className="n">{s.ausente ?? '–'}</td>
                          )}
                          <td className="n">{atendimentos[d]?.[0] ?? '–'}</td>
                          <td className="n">{atendimentos[d]?.[1] ?? '–'}</td>
                          <td className="n">{atendimentos[d] ? total(d) : '–'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            ) : (
              <>
                <section className="es-cx">
                  <h3>Atendentes que trabalham em cada dia</h3>
                  <p>
                    Média do período: {numero(media(trabalham))}. Menor: {menor}, em {dataBr(dias[trabalham.indexOf(menor)])}.{b > hoje ? ' Dias futuros usam o que já está lançado.' : ''}
                  </p>
                  <Barras colunas={dias.map((d, i) => ({ ...coluna(d), partes: [{ valor: trabalham[i], cor: 'var(--pu2-vermelho)', nome: 'Trabalham' }] }))} padrao={DICA_DIA} unidade=" Atendentes" />
                </section>
                {gestor && (
                  <section className="es-cx">
                    <h3>Atendentes em cada situação</h3>
                    <Legenda itens={AUSENCIAS.map((t) => [corTipo(t), `${nomeTipo(t)} (média ${numero(media(dias.map((d) => escala.dia(d).situacoes[t] ?? 0)))})`])} />
                    <Barras colunas={dias.map((d) => ({ ...coluna(d), partes: AUSENCIAS.map((t) => ({ valor: escala.dia(d).situacoes[t] ?? 0, cor: corTipo(t), nome: nomeTipo(t) })) }))} padrao={DICA_DIA} />
                  </section>
                )}
              </>
            )}
          </div>
          {!tabela && (
            <div className="gf-folha">
              {comHorario.length > 0 && (
                <section className="es-cx">
                  <h3>Média de disponíveis por horário</h3>
                  <p>Mostra os horários mais apertados, como o do almoço.</p>
                  <Barras
                    minimo={minimo}
                    colunas={escala.faixas.map((m, i) => ({
                      rotulo: m % 60 ? '' : hora(m),
                      nome: `Das ${hora(m)} às ${hora(m + 30)}`,
                      partes: [{ valor: Math.round(media(comHorario.map((d) => escala.dia(d).porHora[i])) * 10) / 10, cor: 'var(--pu2-vermelho)', nome: 'Disponíveis' }],
                    }))}
                    padrao="Passe o mouse ou toque em um horário."
                    unidade=" disponíveis, em média"
                  />
                </section>
              )}
              <section className="es-cx">
                <h3>Atendimentos por dia</h3>
                {comAtend.length ? (
                  <>
                    <Legenda
                      itens={[
                        ['var(--gf-1)', 'Balcão Virtual'],
                        ['var(--gf-2)', 'Balcão Presencial'],
                      ]}
                    />
                    <p>
                      Média: {numero(media(comAtend.map(total)))} por dia, ou {numero(media(comAtend.filter((d) => escala.dia(d).trabalham).map((d) => total(d) / escala.dia(d).trabalham)))} por Atendente que trabalhou.
                    </p>
                    <Barras
                      colunas={comAtend.map((d) => ({
                        ...coluna(d),
                        partes: [
                          { valor: atendimentos[d][0], cor: 'var(--gf-1)', nome: 'Virtual' },
                          { valor: atendimentos[d][1], cor: 'var(--gf-2)', nome: 'Presencial' },
                        ],
                      }))}
                      padrao={DICA_DIA}
                    />
                  </>
                ) : (
                  <p>Nenhum atendimento informado neste período.</p>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
