/** Atendimentos do Balcão Virtual e do Balcão Presencial, por dia. */
import React, { useState } from 'react';
import { salvarAtendimentos } from '../../services/escalaAtendentesService';
import { TituloTela } from '../prazos-upjs/pecas';
import { dataBr, diaMes, nomeMes, numero, semana, somarMes, ultimoDia, type Escala } from './escalaRegras';

export const TelaAtendimentos: React.FC<{ escala: Escala; dia: string; onSalvo: (mensagem: string) => void; onVoltar: () => void }> = ({ escala, dia, onSalvo, onVoltar }) => {
  const { hoje, atendimentos, desde } = escala.dados;
  const [mes, setMes] = useState((dia > hoje ? hoje : dia).slice(0, 7));
  const [digitado, setDigitado] = useState<Record<string, [string, string]>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const fim = ultimoDia(mes) > hoje ? hoje : ultimoDia(mes);
  const dias = escala.uteis(`${mes}-01`, fim).reverse();

  const guardado = (d: string): [string, string] => (atendimentos[d] ? [String(atendimentos[d][0]), String(atendimentos[d][1])] : ['', '']);
  const valor = (d: string) => digitado[d] ?? guardado(d);
  const mudar = (d: string, k: 0 | 1, texto: string) => {
    const novo: [string, string] = [...valor(d)];
    novo[k] = texto.replace(/\D/g, '').slice(0, 4);
    setDigitado({ ...digitado, [d]: novo });
    setErro(null);
  };
  const mudados = Object.keys(digitado).filter((d) => digitado[d].join() !== guardado(d).join());
  const soma = (k: 0 | 1) => dias.reduce((s, d) => s + (+valor(d)[k] || 0), 0);

  const salvar = async () => {
    const incompleto = mudados.sort().find((d) => (digitado[d][0] === '') !== (digitado[d][1] === ''));
    if (incompleto) return setErro(`Preencha os dois balcões em ${dataBr(incompleto)}. Se não houve atendimento, digite 0.`);
    setOcupado(true);
    const r = await salvarAtendimentos(mudados.map((d) => ({ dia: d, v: digitado[d][0] === '' ? null : +digitado[d][0], p: digitado[d][1] === '' ? null : +digitado[d][1] })));
    setOcupado(false);
    if (!r.sucesso) return setErro(r.erro ?? 'Não foi possível salvar.');
    onSalvo('Atendimentos salvos. Os gráficos já usam os números novos.');
  };

  return (
    <div className="es-tela">
      <TituloTela icone="estatisticas" onVoltar={onVoltar}>
        Atendimentos
      </TituloTela>
      <div className="es-nav">
        <b>{nomeMes(mes)}</b>
        <button type="button" className="pz-botao-leve" disabled={mes <= desde.slice(0, 7)} onClick={() => setMes(somarMes(mes, -1))}>
          ‹ Mês anterior
        </button>
        <button type="button" className="pz-botao-leve" disabled={mes >= hoje.slice(0, 7)} onClick={() => setMes(somarMes(mes, 1))}>
          Próximo mês ›
        </button>
      </div>
      <p className="pu2-ajuda" style={{ marginBottom: 10 }}>
        Digite os números de cada dia. O total e a média são calculados sozinhos. Para apagar um dia, deixe os dois campos vazios.
      </p>
      <section className="es-cx es-rol">
        <table className="es-tab">
          <thead>
            <tr>
              <th>Dia</th>
              <th className="n">Balcão Virtual</th>
              <th className="n">Balcão Presencial</th>
              <th className="n">Total</th>
              <th className="n es-esc">Atendentes no dia</th>
              <th className="n es-esc">Média por Atendente</th>
            </tr>
          </thead>
          <tbody>
            {dias.map((d) => {
              const [v, p] = valor(d);
              const total = v !== '' && p !== '' ? +v + +p : null;
              const pessoas = escala.dia(d).trabalham;
              return (
                <tr key={d}>
                  <td>
                    {semana(d).slice(0, 3)}, {diaMes(d)}
                  </td>
                  {([0, 1] as const).map((k) => (
                    <td key={k} className="n">
                      <input className="pu2-entrada" inputMode="numeric" aria-label={`${k ? 'Balcão Presencial' : 'Balcão Virtual'}, ${dataBr(d)}`} value={k ? p : v} onChange={(e) => mudar(d, k, e.target.value)} />
                    </td>
                  ))}
                  <td className="n">
                    <b>{total ?? '–'}</b>
                  </td>
                  <td className="n es-esc">{pessoas}</td>
                  <td className="n es-esc">{total !== null && pessoas ? numero(total / pessoas) : '–'}</td>
                </tr>
              );
            })}
            {dias.length === 0 && (
              <tr>
                <td colSpan={6}>Nenhum dia com expediente até hoje neste mês.</td>
              </tr>
            )}
          </tbody>
          {dias.length > 0 && (
            <tfoot>
              <tr>
                <td>Mês</td>
                <td className="n">{soma(0)}</td>
                <td className="n">{soma(1)}</td>
                <td className="n">{soma(0) + soma(1)}</td>
                <td className="es-esc" />
                <td className="es-esc" />
              </tr>
            </tfoot>
          )}
        </table>
      </section>
      {erro && (
        <p className="es-erro" role="alert">
          {erro}
        </p>
      )}
      <div className="pu2-acoes">
        <button type="button" className="pu2-botao pu2-botao-primario" disabled={!mudados.length || ocupado} onClick={() => void salvar()}>
          {ocupado ? 'Salvando…' : `Salvar${mudados.length ? ` (${mudados.length} ${mudados.length === 1 ? 'dia' : 'dias'})` : ''}`}
        </button>
      </div>
    </div>
  );
};
