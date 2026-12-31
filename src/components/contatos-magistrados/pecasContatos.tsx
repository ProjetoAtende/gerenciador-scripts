/** Peças comuns às telas do Contatos de Magistrados. */
import React, { useEffect, useRef, useState } from 'react';
import { copiarTexto } from './copiar';
import { IconePrazos, type NomeIconePrazos } from '../prazos-upjs/IconePrazos';
import { DIAS, nomeVaga, nomeVara, VAGAS, VARAS, type CampoExtra, type Vaga } from './contatosRegras';

export const Dias: React.FC<{ dias: string[] }> = ({ dias }) => (
  <span className="ct-dias" role="img" aria-label={`Dias presenciais: ${dias.join(', ') || 'não informados'}`}>
    {DIAS.map((d) => (
      <i key={d} className={dias.includes(d) ? 'on' : ''} aria-hidden="true">
        {d}
      </i>
    ))}
  </span>
);

export const Copiar: React.FC<{ texto: string; rotulo: string; grande?: boolean }> = ({ texto, rotulo, grande }) => {
  const [estado, setEstado] = useState<'' | 'ok' | 'erro'>('');
  const relogio = useRef(0);
  useEffect(() => () => window.clearTimeout(relogio.current), []);
  const copiar = async () => {
    setEstado((await copiarTexto(texto)) ? 'ok' : 'erro');
    window.clearTimeout(relogio.current);
    relogio.current = window.setTimeout(() => setEstado(''), 1800);
  };
  const aviso = estado === 'ok' ? 'Copiado!' : estado === 'erro' ? 'Não copiou' : '';
  return (
    <button type="button" className={grande ? 'pz-botao-leve' : 'ct-copiar'} title={aviso || rotulo} aria-label={grande ? undefined : aviso || rotulo} onClick={() => void copiar()}>
      <IconePrazos nome={estado === 'ok' ? 'check' : 'copiar'} tamanho={grande ? 14 : 16} />
      {grande && (aviso || rotulo)}
    </button>
  );
};

export const Linha: React.FC<{ icone: NomeIconePrazos; rotulo: string; children: React.ReactNode }> = ({ icone, rotulo, children }) => (
  <div className="ct-linha">
    <IconePrazos nome={icone} tamanho={18} />
    <div>
      <small>{rotulo}</small>
      <div className="ct-valor">{children}</div>
    </div>
  </div>
);

/** Campo com rótulo em cima. */
export const Caixa: React.FC<{ rotulo: string; children: React.ReactNode }> = ({ rotulo, children }) => (
  <label className="ct-cx">
    <span>{rotulo}</span>
    {children}
  </label>
);

export const EscolhaVara: React.FC<{ vara: number; onMudar: (n: number) => void; travada?: boolean }> = ({ vara, onMudar, travada }) => (
  <Caixa rotulo="Vara">
    <select className="pu2-selecao" value={vara} disabled={travada} onChange={(e) => onMudar(Number(e.target.value))}>
      {VARAS.map((n) => (
        <option key={n} value={n}>
          {nomeVara(n)}
        </option>
      ))}
    </select>
  </Caixa>
);

/** Grupo de botões em que só um fica marcado. */
export function Opcoes<T extends string>({ rotulo, opcoes, valor, onMudar, travado, classe = '' }: { rotulo: string; opcoes: [T, string][]; valor: T; onMudar: (v: T) => void; travado?: boolean; classe?: string }) {
  return (
    <div className={`pz-formatos ${classe}`} role="group" aria-label={rotulo}>
      {opcoes.map(([v, r]) => (
        <button type="button" key={v} disabled={travado} className={valor === v ? 'marcado' : ''} aria-pressed={valor === v} onClick={() => onMudar(v)}>
          {r}
        </button>
      ))}
    </div>
  );
}
export const OPCOES_VAGA: [Vaga, string][] = VAGAS.map((v) => [v, nomeVaga(v)]);

export const BotoesDias: React.FC<{ dias: string[]; de: string; onMudar: (d: string[]) => void }> = ({ dias, de, onMudar }) => (
  <div className="ct-cx">
    <span>Atendimento presencial</span>
    <div className="pz-formatos ct-botdias" role="group" aria-label={`Dias presenciais: ${de}`}>
      {DIAS.map((d) => (
        <button type="button" key={d} className={dias.includes(d) ? 'marcado' : ''} aria-pressed={dias.includes(d)} onClick={() => onMudar(DIAS.filter((x) => (x === d ? !dias.includes(d) : dias.includes(x))))}>
          {d}
        </button>
      ))}
    </div>
  </div>
);

export const CamposExtras: React.FC<{ campos: CampoExtra[]; de: string; onMudar: (c: CampoExtra[]) => void }> = ({ campos, de, onMudar }) => {
  const mudar = (i: number, parte: Partial<CampoExtra>) => onMudar(campos.map((c, k) => (k === i ? { ...c, ...parte } : c)));
  return (
    <div className="ct-extras">
      <span className="ct-rot">Campos personalizados</span>
      {campos.map((c, i) => (
        <div key={i} className="ct-extra">
          <input className="pu2-entrada" aria-label={`Nome do campo ${i + 1}: ${de}`} placeholder="Nome do campo" maxLength={40} value={c.r} onChange={(e) => mudar(i, { r: e.target.value })} />
          <input className="pu2-entrada" aria-label={`Conteúdo do campo ${i + 1}: ${de}`} placeholder="Conteúdo" maxLength={160} value={c.v} onChange={(e) => mudar(i, { v: e.target.value })} />
          <button type="button" aria-label={`Remover o campo ${i + 1}: ${de}`} onClick={() => onMudar(campos.filter((_, k) => k !== i))}>
            ×
          </button>
        </div>
      ))}
      {campos.length < 10 && (
        <button type="button" className="pz-botao-leve" onClick={() => onMudar([...campos, { r: '', v: '' }])}>
          <IconePrazos nome="mais" tamanho={14} />
          Incluir campo
        </button>
      )}
    </div>
  );
};

export const EscolhaTratamento: React.FC<{ valor: string; de: string; onMudar: (t: '' | 'Dr.' | 'Dra.') => void }> = ({ valor, de, onMudar }) => (
  <Caixa rotulo="Tratamento">
    <select className="pu2-selecao" aria-label={`Tratamento: ${de}`} value={valor} onChange={(e) => onMudar(e.target.value as '' | 'Dr.' | 'Dra.')}>
      <option value="">—</option>
      <option>Dr.</option>
      <option>Dra.</option>
    </select>
  </Caixa>
);

export const AvisoRascunho: React.FC<{ onDescartar: () => void }> = ({ onDescartar }) => (
  <div className="pu2-caixa pu2-caixa-aviso ct-rascunho" role="status">
    <span>Recuperamos o que você estava preenchendo.</span>
    <button type="button" className="pz-botao-leve" onClick={onDescartar}>
      Descartar
    </button>
  </div>
);
export const Erro: React.FC<{ texto: string | null }> = ({ texto }) =>
  texto ? (
    <div className="pu2-caixa pu2-caixa-erro" role="alert">
      {texto}
    </div>
  ) : null;
