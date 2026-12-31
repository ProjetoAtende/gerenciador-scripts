/** Telas só do Gestor: Designações (Curadores) e Configurações (textos do PDF). */
import React, { useCallback, useEffect, useState } from 'react';
import { buscarPessoas, designarCurador, encerrarCurador, listarCuradores, salvarTextos, type Curador, type PessoaContatos, type Resposta } from '../../services/contatosMagistradosService';
import { Dialogo, TituloTela } from '../prazos-upjs/pecas';
import { dataBr, TEXTOS_ORIGINAIS, type Textos } from './contatosRegras';
import { Caixa, Erro } from './pecasContatos';

export const TelaDesignacoes: React.FC<{ onVoltar: () => void }> = ({ onVoltar }) => {
  const [curadores, setCuradores] = useState<Curador[] | null>(null);
  const [termo, setTermo] = useState('');
  const [achados, setAchados] = useState<PessoaContatos[]>([]);
  const [encerrar, setEncerrar] = useState<Curador | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null);

  const carregar = useCallback(async () => {
    const r = await listarCuradores();
    if (r) setCuradores(r);
    else setAviso({ erro: true, texto: 'Não foi possível carregar as designações. Tente de novo em instantes.' });
  }, []);
  useEffect(() => void carregar(), [carregar]);

  // Recarrega também quando a lista de Curadores muda: quem entrou sai da busca.
  useEffect(() => {
    let ativo = true;
    const t = window.setTimeout(() => {
      void buscarPessoas(termo).then((r) => {
        if (ativo) setAchados(r ?? []);
      });
    }, 250);
    return () => {
      ativo = false;
      window.clearTimeout(t);
    };
  }, [termo, curadores]);

  const executar = async (acao: Promise<Resposta>, texto: string) => {
    setOcupado(true);
    setAviso(null);
    const r = await acao;
    if (r.sucesso) await carregar();
    setOcupado(false);
    setAviso(r.sucesso ? { erro: false, texto } : { erro: true, texto: r.erro ?? 'Não foi possível salvar.' });
  };

  return (
    <div className="ct-tela">
      <TituloTela icone="designacoes" onVoltar={onVoltar}>
        Designações
      </TituloTela>
      {aviso && (
        <div className={`pu2-caixa ${aviso.erro ? 'pu2-caixa-erro' : 'pu2-caixa-sucesso'}`} role={aviso.erro ? 'alert' : 'status'}>
          {aviso.texto}
        </div>
      )}
      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo">Designar Curador(a)</h3>
        <div className="pu2-bloco">
          <Caixa rotulo="Pessoa do TJSP Atende">
            <input className="pu2-entrada" autoComplete="off" placeholder="Digite o nome ou o e-mail" value={termo} onChange={(e) => setTermo(e.target.value)} />
          </Caixa>
          <ul className="pz-achados" aria-label="Pessoas encontradas">
            {achados.map((a) => (
              <li key={a.usuario_id}>
                <button
                  type="button"
                  disabled={ocupado}
                  aria-label={`Designar ${a.nome}`}
                  onClick={() => {
                    setTermo('');
                    void executar(designarCurador(a.usuario_id), `${a.nome} já pode atualizar os contatos.`);
                  }}
                >
                  <strong>{a.nome}</strong>
                  <small>{a.email}</small>
                  <span className="ct-designar">Designar</span>
                </button>
              </li>
            ))}
            {achados.length === 0 && <li className="pu2-ajuda">Ninguém encontrado no TJSP Atende. Para quem ainda não tem perfil, digite ao menos 3 letras.</li>}
          </ul>
          <p className="pu2-ajuda">O Curador atualiza contatos, programa substituições, analisa os erros reportados e consulta o Histórico. Não designa outras pessoas nem vê o Log de Acessos.</p>
        </div>
      </section>
      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo">Curadores{curadores && ` (${curadores.length})`}</h3>
        {!curadores ? (
          <p className="pu2-carregando">Carregando…</p>
        ) : curadores.length === 0 ? (
          <div className="pu2-vazio">Ninguém designado ainda.</div>
        ) : (
          curadores.map((c) => (
            <div key={c.usuario_id} className="pu2-bloco pz-des">
              <div className="pz-linha-topo">
                <div>
                  <strong>{c.nome}</strong>
                  <div className="pu2-ajuda">Desde {dataBr(c.desde)}</div>
                </div>
                <button type="button" className="pz-botao-leve" disabled={ocupado} aria-label={`Encerrar a designação de ${c.nome}`} onClick={() => setEncerrar(c)}>
                  Encerrar
                </button>
              </div>
            </div>
          ))
        )}
      </section>
      {encerrar && (
        <Dialogo titulo="Encerrar designação" ocupado={ocupado} onFechar={() => setEncerrar(null)}>
          <p>
            <strong>{encerrar.nome}</strong> deixa de atualizar os contatos e volta a só consultar. O que já fez continua no Histórico.
          </p>
          <div className="pu2-acoes">
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={ocupado} onClick={() => setEncerrar(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="pu2-botao pu2-botao-primario"
              disabled={ocupado}
              onClick={() => void executar(encerrarCurador(encerrar.usuario_id), `Designação de ${encerrar.nome} encerrada.`).then(() => setEncerrar(null))}
            >
              Encerrar
            </button>
          </div>
        </Dialogo>
      )}
    </div>
  );
};

export const TelaConfiguracoes: React.FC<{ textos: Textos; onSalvo: () => void; onVoltar: () => void }> = ({ textos, onSalvo, onVoltar }) => {
  const [t, setT] = useState(textos);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const igual = (a: Textos, b: Textos) => a.aviso.trim() === b.aviso.trim() && a.fontes.trim() === b.fontes.trim();
  const salvar = async () => {
    setOcupado(true);
    setErro(null);
    const r = await salvarTextos(igual(t, TEXTOS_ORIGINAIS) ? null : t);
    setOcupado(false);
    if (r.sucesso) onSalvo();
    else setErro(r.erro ?? 'Não foi possível salvar.');
  };
  return (
    <div className="ct-tela">
      <TituloTela icone="configuracoes" onVoltar={onVoltar}>
        Configurações
      </TituloTela>
      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo">Textos da Versão para Impressão</h3>
        <div className="pu2-bloco">
          <Caixa rotulo="Quadro “Antes de escrever ao gabinete” (vazio: o quadro não sai)">
            <textarea className="pu2-entrada" rows={4} maxLength={1000} value={t.aviso} onChange={(e) => setT({ ...t, aviso: e.target.value })} />
          </Caixa>
          <Caixa rotulo="Fontes, no fim do documento">
            <textarea className="pu2-entrada" rows={4} maxLength={1000} value={t.fontes} onChange={(e) => setT({ ...t, fontes: e.target.value })} />
          </Caixa>
          <Erro texto={erro} />
          <div className="pu2-acoes">
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={ocupado || igual(t, TEXTOS_ORIGINAIS)} onClick={() => setT(TEXTOS_ORIGINAIS)}>
              Restaurar o original
            </button>
            <button type="button" className="pu2-botao pu2-botao-primario" disabled={ocupado || igual(t, textos)} onClick={() => void salvar()}>
              Salvar
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
