/** Erros Reportados: o que os Atendentes apontaram, para o Gestor e os Curadores analisarem. */
import React, { useState } from 'react';
import { fecharReporte, type Reporte } from '../../services/contatosMagistradosService';
import { Dialogo, TituloTela } from '../prazos-upjs/pecas';
import { dataBr, nomeVaga, nomeVara } from './contatosRegras';
import { Erro, Opcoes } from './pecasContatos';

interface Props {
  reportes: Reporte[];
  onCorrigir: (r: Reporte) => void;
  onFechado: () => void;
  onVara: (n: number) => void;
  onVoltar: () => void;
}
export const TelaReportes: React.FC<Props> = ({ reportes, onCorrigir, onFechado, onVara, onVoltar }) => {
  const [aba, setAba] = useState<'abertos' | 'analisados'>('abertos');
  const [fechando, setFechando] = useState<{ reporte: Reporte; situacao: 'corrigido' | 'dispensado' } | null>(null);
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const abertos = reportes.filter((r) => r.situacao === 'aberto');
  const analisados = reportes.filter((r) => r.situacao !== 'aberto');
  const lista = aba === 'abertos' ? abertos : analisados;

  const abrir = (reporte: Reporte, situacao: 'corrigido' | 'dispensado') => {
    setTexto('');
    setErro(null);
    setFechando({ reporte, situacao });
  };
  const confirmar = async () => {
    if (!fechando) return;
    setOcupado(true);
    setErro(null);
    const r = await fecharReporte(fechando.reporte.id, fechando.situacao, texto.trim());
    setOcupado(false);
    if (!r.sucesso) return setErro(r.erro ?? 'Não foi possível salvar.');
    setFechando(null);
    onFechado();
  };

  return (
    <div className="ct-tela">
      <TituloTela icone="reporte" onVoltar={onVoltar}>
        Erros Reportados (<em>{abertos.length}</em>)
      </TituloTela>
      <Opcoes
        classe="ct-abas"
        rotulo="Situação"
        valor={aba}
        onMudar={setAba}
        opcoes={[
          ['abertos', `Para analisar (${abertos.length})`],
          ['analisados', `Analisados (${analisados.length})`],
        ]}
      />
      {lista.map((r) => (
        <article key={r.id} className="pu2-bloco ct-rep" aria-label={`${nomeVara(r.vara)}, ${nomeVaga(r.vaga)}`}>
          <div className="ct-rep-topo">
            <b>
              {nomeVara(r.vara)}, {nomeVaga(r.vaga)}
            </b>
            {r.oque.map((o) => (
              <span key={o} className="ct-tag">
                {o}
              </span>
            ))}
            <small>
              {r.por}, em {dataBr(r.dia)}
            </small>
          </div>
          <p>{r.texto}</p>
          {r.situacao === 'aberto' ? (
            <div className="ct-rep-a">
              <button type="button" className="pu2-botao pu2-botao-primario" onClick={() => onCorrigir(r)}>
                Atualizar Contato
              </button>
              <button type="button" className="pz-botao-leve" onClick={() => onVara(r.vara)}>
                Ver a Vara
              </button>
              <button type="button" className="pz-botao-leve" onClick={() => abrir(r, 'corrigido')}>
                Já foi corrigido
              </button>
              <button type="button" className="pz-botao-leve" onClick={() => abrir(r, 'dispensado')}>
                Não precisa alterar
              </button>
            </div>
          ) : (
            <p className="ct-resp">
              <b>{r.situacao === 'corrigido' ? 'Corrigido' : 'Sem alteração'}</b> por {r.quem}: {r.resposta}
            </p>
          )}
        </article>
      ))}
      {!lista.length && <div className="pu2-vazio">Nenhum erro reportado aqui.</div>}
      {fechando && (
        <Dialogo titulo={fechando.situacao === 'corrigido' ? 'Marcar como corrigido' : 'Encerrar sem alteração'} ocupado={ocupado} onFechar={() => setFechando(null)}>
          <p>
            {nomeVara(fechando.reporte.vara)}, {nomeVaga(fechando.reporte.vaga)}: {fechando.reporte.oque.join(', ')}.
          </p>
          <label className="pz-observa">
            {fechando.situacao === 'corrigido' ? 'O que foi corrigido' : 'Por que não precisa alterar'}
            <textarea className="pu2-entrada" rows={2} maxLength={200} value={texto} onChange={(e) => setTexto(e.target.value)} />
          </label>
          <Erro texto={erro} />
          <div className="pu2-acoes">
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={ocupado} onClick={() => setFechando(null)}>
              Voltar
            </button>
            <button type="button" className="pu2-botao pu2-botao-primario" disabled={ocupado || texto.trim().length < 3} onClick={() => void confirmar()}>
              Confirmar
            </button>
          </div>
        </Dialogo>
      )}
    </div>
  );
};
