/**
 * Contatos dos Magistrados da Vara, dentro da Nova Anotação (v3, 1.3.2). Os dados e os
 * cartões são os do aplicativo Contatos de Magistrados, com a substituição do dia.
 * O banco só responde a quem é do TJSP Atende.
 */
import React, { useEffect, useState } from 'react';
import '../prazos-upjs/prazosUpjs.css';
import '../contatos-magistrados/contatosMagistrados.css';
import { useSettings } from '../../contexts/SettingsContext';
import { obterDados, type DadosContatos } from '../../services/contatosMagistradosService';
import { dataBr, nomeVara, VAGAS } from '../contatos-magistrados/contatosRegras';
import { CartaoVaga } from '../contatos-magistrados/TelaVara';
import { IconePrazos } from '../prazos-upjs/IconePrazos';

interface Props {
  vara: number | null;
  /** Sem Vara: opções para escolher aqui mesmo. */
  opcoes: number[];
  onVara: (v: number) => void;
  onAbrir: (vara: number) => void;
}
export const ContatosDaVara: React.FC<Props> = ({ vara, opcoes, onVara, onAbrir }) => {
  const { darkMode: escuro } = useSettings();
  const [dados, setDados] = useState<DadosContatos | 'sem-acesso' | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    let ativo = true;
    setCarregando(true);
    void obterDados().then((r) => {
      if (!ativo) return;
      setDados(r);
      setCarregando(false);
    });
    return () => {
      ativo = false;
    };
  }, [tentativa]);

  const prontos = dados && dados !== 'sem-acesso' ? dados : null;
  return (
    <section className="pu2 prazos contatos pu2-contatos-vara" data-tema={escuro ? 'escuro' : 'claro'} aria-label="Contatos da Vara">
      <header>
        <IconePrazos nome="martelo" tamanho={20} />
        <strong>{vara ? `Contatos da ${nomeVara(vara)}` : 'Contatos da Vara'}</strong>
        {prontos && <small>Contatos de Magistrados, hoje ({dataBr(prontos.hoje)})</small>}
      </header>
      {vara === null ? (
        <label className="ct-cx pu2-contatos-escolha">
          <span>Qual é a Vara? Ela também fica preenchida na anotação.</span>
          <select className="pu2-selecao" value="" onChange={(e) => e.target.value && onVara(Number(e.target.value))}>
            <option value="">Selecione…</option>
            {opcoes.map((v) => (
              <option key={v} value={v}>
                {nomeVara(v)}
              </option>
            ))}
          </select>
        </label>
      ) : carregando ? (
        <p className="pu2-ajuda">Carregando os contatos…</p>
      ) : dados === 'sem-acesso' ? (
        <p className="pu2-ajuda">Seu usuário não tem acesso aos contatos. Peça ao Gestor.</p>
      ) : !prontos ? (
        <p className="pu2-ajuda" role="alert">
          Não foi possível carregar os contatos.{' '}
          <button type="button" className="pz-botao-leve" onClick={() => setTentativa((n) => n + 1)}>
            Tentar de novo
          </button>
        </p>
      ) : (
        <>
          <div className="ct-vagas">
            {VAGAS.map((g) => (
              <CartaoVaga key={g} cadastro={prontos} vara={vara} vaga={g} hoje={prontos.hoje} />
            ))}
          </div>
          <footer>
            <span>Titular I ou II? No Eproc, veja o campo “Órgão Julgador”.</span>
            <button type="button" className="pz-botao-leve" onClick={() => onAbrir(vara)}>
              Abrir no aplicativo
            </button>
          </footer>
        </>
      )}
    </section>
  );
};
