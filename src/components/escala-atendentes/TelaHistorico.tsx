/** Quem lançou, alterou ou excluiu (só o Gestor). */
import React, { useEffect, useState } from 'react';
import { listarHistoricoEscala, type RegistroEscala } from '../../services/escalaAtendentesService';
import { TituloTela } from '../prazos-upjs/pecas';

const quando = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

export const TelaHistorico: React.FC<{ onVoltar: () => void }> = ({ onVoltar }) => {
  const [linhas, setLinhas] = useState<RegistroEscala[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [pular, setPular] = useState(0);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    let ativo = true;
    void listarHistoricoEscala(pular).then((r) => {
      if (!ativo) return;
      setFalhou(!r);
      if (!r) return;
      setTotal(r.total);
      setLinhas((antes) => (pular ? [...antes, ...r.registros.filter((n) => !antes.some((x) => x.id === n.id))] : r.registros));
    });
    return () => {
      ativo = false;
    };
  }, [pular]);
  return (
    <div className="es-tela">
      <TituloTela icone="historico" onVoltar={onVoltar}>
        Histórico
      </TituloTela>
      {falhou && (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          Não foi possível carregar o Histórico.
        </div>
      )}
      {total === null ? (
        !falhou && <p className="pu2-carregando">Carregando…</p>
      ) : total === 0 ? (
        <div className="pu2-vazio">Nada registrado ainda.</div>
      ) : (
        <section className="es-cx es-rol">
          <table className="es-tab">
            <thead>
              <tr>
                <th>Quando</th>
                <th>Quem</th>
                <th>O que mudou</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{quando.format(new Date(l.em))}</td>
                  <td>{l.por}</td>
                  <td>{l.texto}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {linhas.length < total && (
            <button type="button" className="pz-botao-leve" style={{ marginTop: 10 }} onClick={() => setPular(linhas.length)}>
              Mostrar mais ({total - linhas.length})
            </button>
          )}
        </section>
      )}
    </div>
  );
};
