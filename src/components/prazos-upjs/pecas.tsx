/** Peças comuns às telas de Prazos das UPJs. */
import React, { useEffect, useRef, useState } from 'react';
import { complementarProcesso, formatarProcessoCnj, processoCompleto } from '../../services/prioridadesDjenService';
import { localizarProcesso } from '../../services/prioridadesV2Service';
import type { Upj } from '../../types/Prioridades';
import { codigoUpjPorVara } from '../../services/prioridadesUpjFaixa';
import { upjRomano, varasDaUpjV2 } from '../prioridades-v2/prioridadesV2Rotulos';
import { IconePrazos, type NomeIconePrazos } from './IconePrazos';
import { completo, dataBr, dataRef, ehFuturo, itemPorId, mesesRecentes, mesTexto, OUTROS_PRONTOS, semanasDoMes, type FormatoPrazo, type Prazo } from './prazosRegras';

/** "16.ª a 20.ª" */
export function faixaCurta(upj: Pick<Upj, 'codigo'>): string {
  const v = varasDaUpjV2(upj);
  return v.length ? `${v[0]}.ª a ${v[v.length - 1]}.ª` : '';
}
export const nomeUpj = (upj: Upj | null | undefined) => (upj ? `UPJ ${upjRomano(upj) ?? upj.nome}` : 'UPJ');

/** Nome do prazo com o trecho em negrito da planilha. */
export const NomeItem: React.FC<{ id: string }> = ({ id }) => {
  const item = itemPorId(id);
  if (!item) return <>{id}</>;
  if (!item.forte) return <>{item.nome}</>;
  const [antes, depois] = item.nome.split(item.forte);
  return (
    <>
      {antes}
      <strong>{item.forte}</strong>
      {depois}
    </>
  );
};

export const TituloTela: React.FC<{ icone: NomeIconePrazos; children: React.ReactNode; onVoltar: () => void; acoes?: React.ReactNode }> = ({ icone, children, onVoltar, acoes }) => (
  <div className="pu2-titulo-tela">
    <h2>
      <IconePrazos nome={icone} tamanho="0.9em" />
      <span>{children}</span>
    </h2>
    <div className="pz-acoes-titulo">
      {acoes}
      <button type="button" className="pu2-botao pu2-botao-link" onClick={onVoltar}>
        <IconePrazos nome="voltar" tamanho={14} />
        Voltar
      </button>
    </div>
  </div>
);

export const Dialogo: React.FC<{ titulo: string; largo?: boolean; ocupado?: boolean; onFechar: () => void; children: React.ReactNode }> = ({ titulo, largo, ocupado, onFechar, children }) => {
  const quadro = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    quadro.current?.focus();
    return () => antes?.focus?.();
  }, []);
  return (
    <div
      className="pu2-dialogo-fundo"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation(); // o Esc fecha só o quadro, não o aplicativo
          if (!ocupado) onFechar();
        }
        if (e.key !== 'Tab' || !quadro.current) return;
        const focaveis = [...quadro.current.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, textarea')];
        const primeiro = focaveis[0];
        const ultimo = focaveis[focaveis.length - 1];
        if (e.shiftKey && (document.activeElement === primeiro || document.activeElement === quadro.current)) {
          e.preventDefault();
          ultimo?.focus();
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault();
          primeiro?.focus();
        }
      }}
    >
      <div ref={quadro} tabIndex={-1} className={`pu2-dialogo pz-dialogo${largo ? ' largo' : ''}`} role="dialog" aria-modal="true" aria-label={titulo}>
        <h3>{titulo}</h3>
        {children}
      </div>
    </div>
  );
};

const FORMATOS: [FormatoPrazo, string][] = [
  ['emdia', 'Em Dia'],
  ['data', 'Data'],
  ['semana', 'Semana'],
  ['quinzena', 'Quinzena'],
  ['mes', 'Mês'],
  ['outros', 'Outros'],
];

interface CampoPrazoProps {
  rotulo: string;
  valor: Prazo | null;
  onMudar: (p: Prazo | null) => void;
  /** Dia em que o prazo é (ou foi) informado: limite das datas e valor de "Em Dia". */
  informadoEm: string;
  /** Último prazo, para o botão "Repetir o último". */
  ultimo?: Prazo;
  menor?: boolean;
}
export const CampoPrazo: React.FC<CampoPrazoProps> = ({ rotulo, valor: p, onMudar, informadoEm, ultimo, menor }) => {
  const trocar = (f: FormatoPrazo) => {
    if (p?.f === f) return onMudar(null);
    const mes = p?.mes ?? informadoEm.slice(0, 7);
    onMudar(f === 'semana' || f === 'quinzena' || f === 'mes' ? { f, mes } : f === 'data' ? { f, data: '' } : f === 'outros' ? { f, txt: '' } : { f });
  };
  const meses = mesesRecentes(informadoEm);
  if (p?.mes && !meses.includes(p.mes)) meses.push(p.mes);
  const conta = completo(p) ? dataRef(p, informadoEm) : null;
  const ordinais = p?.f === 'semana' ? Array.from({ length: semanasDoMes(p.mes ?? '') }, (_, i) => i + 1) : [1, 2];

  return (
    <div className={`pz-campo${menor ? ' menor' : ''}`}>
      <div className="pz-formatos" role="group" aria-label={`Formato: ${rotulo}`}>
        {FORMATOS.map(([f, r]) => (
          <button type="button" key={f} className={p?.f === f ? 'marcado' : ''} aria-pressed={p?.f === f} onClick={() => trocar(f)}>
            {r}
          </button>
        ))}
        {ultimo && !p && (
          <button type="button" className="pz-repetir" onClick={() => onMudar({ ...ultimo })}>
            <IconePrazos nome="reiteradas" tamanho={13} />
            Repetir o último
          </button>
        )}
      </div>
      {p && p.f !== 'emdia' && (
        <div className="pz-valor">
          {p.f === 'data' && (
            <input type="date" className="pu2-entrada" max={informadoEm} value={p.data ?? ''} aria-label={`Data: ${rotulo}`} onChange={(e) => onMudar({ ...p, data: e.target.value })} />
          )}
          {(p.f === 'semana' || p.f === 'quinzena') && (
            <>
              <div className="pz-ordinais" role="group" aria-label={`Qual ${p.f}: ${rotulo}`}>
                {ordinais.map((n) => (
                  <button type="button" key={n} className={p.n === n ? 'marcado' : ''} aria-pressed={p.n === n} onClick={() => onMudar({ ...p, n })}>
                    {n}.ª
                  </button>
                ))}
              </div>
              <span>{p.f} de</span>
            </>
          )}
          {p.mes !== undefined && (
            <select
              className="pu2-selecao"
              aria-label={`Mês: ${rotulo}`}
              value={p.mes}
              onChange={(e) => {
                const mes = e.target.value;
                // Fevereiro pode não ter a 5.ª semana: a escolha é desfeita em vez de ir errada.
                onMudar({ ...p, mes, ...(p.f === 'semana' && p.n && p.n > semanasDoMes(mes) ? { n: undefined } : {}) });
              }}
            >
              {meses.map((m) => (
                <option key={m} value={m}>
                  {mesTexto(m)}
                </option>
              ))}
            </select>
          )}
          {p.f === 'outros' && (
            <>
              <input className="pu2-entrada" maxLength={40} placeholder="Escreva ou escolha ao lado" value={p.txt ?? ''} aria-label={`Texto: ${rotulo}`} onChange={(e) => onMudar({ ...p, txt: e.target.value })} />
              {OUTROS_PRONTOS.map((t) => (
                <button type="button" key={t} className="pz-pronto" onClick={() => onMudar({ ...p, txt: t })}>
                  {t}
                </button>
              ))}
            </>
          )}
        </div>
      )}
      {p && ehFuturo(p, informadoEm) ? (
        <p className="pz-erro" role="alert">
          Esta data é posterior a {dataBr(informadoEm)}, dia do informe. Confira o mês e o ano.
        </p>
      ) : (
        completo(p) &&
        p.f !== 'data' && (
          <p className="pu2-ajuda">{conta ? <>Nas contas, vale como <strong>{dataBr(conta)}</strong>.</> : 'Aparece como texto e não entra nas contas de prazo.'}</p>
        )
      )}
    </div>
  );
};

export const GradeUpj: React.FC<{ upjs: Upj[]; escolhida: string | null; onEscolher: (id: string) => void; grande?: boolean }> = ({ upjs, escolhida, onEscolher, grande }) => (
  <div className={`pz-grade-upj${grande ? ' grande' : ''}`} role="group" aria-label="UPJs">
    {upjs.map((u) => (
      <button type="button" key={u.id} className={escolhida === u.id ? 'marcado' : ''} aria-pressed={escolhida === u.id} onClick={() => onEscolher(u.id)}>
        <b>{nomeUpj(u)}</b>
        <small>{faixaCurta(u)} VC</small>
      </button>
    ))}
  </div>
);

export const BuscaVara: React.FC<{ upjs: Upj[]; onVara: (vara: number, upj: Upj) => void; grande?: boolean }> = ({ upjs, onVara, grande }) => {
  const [texto, setTexto] = useState('');
  const [aberta, setAberta] = useState(false);
  const [indice, setIndice] = useState(0);
  const raiz = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const idLista = React.useId();
  const numero = texto.replace(/\D/g, '').replace(/^0+/, '');
  const opcoes = upjs
    .flatMap((upj) => varasDaUpjV2(upj).map((vara) => ({ vara, upj })))
    .filter((o) => (numero ? String(o.vara).startsWith(numero) : !texto.trim()))
    .sort((a, b) => Number(String(b.vara) === numero) - Number(String(a.vara) === numero) || a.vara - b.vara);

  const ir = (o: { vara: number; upj: Upj }) => {
    setTexto('');
    setAberta(false);
    setIndice(0);
    campo.current?.blur();
    onVara(o.vara, o.upj);
  };
  const aoTeclar = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAberta(true);
      setIndice((i) => Math.max(0, Math.min(opcoes.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter' && opcoes[indice]) {
      e.preventDefault();
      ir(opcoes[indice]);
    } else if (e.key === 'Escape' && aberta) {
      // Sem isto, o Esc fecharia o aplicativo inteiro.
      e.stopPropagation();
      setAberta(false);
    }
  };

  return (
    <div className={`pz-vara${grande ? ' grande' : ''}`} ref={raiz} onBlur={(e) => !raiz.current?.contains(e.relatedTarget as Node) && setAberta(false)}>
      <input
        ref={campo}
        className="pu2-entrada"
        role="combobox"
        aria-expanded={aberta}
        aria-controls={idLista}
        aria-activedescendant={aberta && opcoes[indice] ? `${idLista}-${opcoes[indice].vara}` : undefined}
        aria-autocomplete="list"
        aria-label="Vara"
        inputMode="numeric"
        autoComplete="off"
        placeholder={grande ? 'Ou informe a Vara (digite ou escolha na lista)' : 'Digite ou selecione a Vara'}
        value={texto}
        onFocus={() => setAberta(true)}
        onClick={() => setAberta(true)}
        onChange={(e) => {
          setTexto(e.target.value);
          setAberta(true);
          setIndice(0);
        }}
        onKeyDown={aoTeclar}
      />
      <span className="pz-seta" aria-hidden="true">
        ▼
      </span>
      {aberta && (
        <ul role="listbox" id={idLista} aria-label="Varas">
          {opcoes.map((o, i) => (
            <li
              key={o.vara}
              id={`${idLista}-${o.vara}`}
              role="option"
              aria-selected={i === indice}
              ref={(el) => {
                if (i === indice) el?.scrollIntoView?.({ block: 'nearest' });
              }}
              onMouseDown={(e) => {
                e.preventDefault();
                ir(o);
              }}
            >
              <b>{o.vara}.ª Vara Cível</b>
              <small>{nomeUpj(o.upj)}</small>
            </li>
          ))}
          {opcoes.length === 0 && <li className="vazio">Não há essa Vara. Elas vão da 1.ª à 45.ª.</li>}
        </ul>
      )}
    </div>
  );
};

type EstadoBusca = { tipo: 'parada' } | { tipo: 'buscando'; demorada: boolean } | { tipo: 'aviso'; texto: string };

/** `dica`: texto do campo grande. `exigeVara`: não basta a UPJ, e a pesquisa começa sozinha com o número completo. */
interface BuscaProcessoProps {
  upjs: Upj[];
  onAchar: (processo: string, vara: number | null, upj: Upj) => void;
  grande?: boolean;
  dica?: string;
  exigeVara?: boolean;
}
/** Acha a UPJ do processo: primeiro na DJEN (rápida); se ela não souber, no Datajud (pode demorar). */
export const BuscaProcesso: React.FC<BuscaProcessoProps> = ({ upjs, onAchar, grande, dica = 'Digite o número do processo para localizar a UPJ', exigeVara }) => {
  const [texto, setTexto] = useState('');
  const [estado, setEstado] = useState<EstadoBusca>({ tipo: 'parada' });
  const consulta = useRef(0);
  useEffect(() => () => void consulta.current++, []); // saiu da tela: ignora a resposta

  const parar = () => {
    consulta.current++;
    setEstado({ tipo: 'parada' });
  };

  const buscar = async (digitado: string) => {
    const { numero } = complementarProcesso(digitado);
    if (!processoCompleto(numero)) return setEstado({ tipo: 'aviso', texto: 'Número incompleto. Digite ao menos até o ano (ex.: 1076547-84.2025).' });
    const id = ++consulta.current;
    setTexto(formatarProcessoCnj(numero));
    let falha = '';
    let soUpj: Upj | null = null;
    for (const modo of ['rapido', 'completo'] as const) {
      setEstado({ tipo: 'buscando', demorada: modo === 'completo' });
      const r = await localizarProcesso(numero, modo);
      if (id !== consulta.current) return;
      if (!r.ok) {
        falha = r.erro;
        continue;
      }
      falha = '';
      const { escopo, vara, upj: achada } = r.resultado;
      if (escopo.situacao === 'fora') return setEstado({ tipo: 'aviso', texto: 'Este processo não é das UPJs Cíveis do Foro Central.' });
      const codigo = achada?.codigo ?? (vara !== null ? codigoUpjPorVara(vara) : null);
      const upj = upjs.find((u) => u.codigo === codigo);
      if (upj && exigeVara && vara === null) soUpj = upj;
      else if (upj) {
        setEstado({ tipo: 'parada' });
        setTexto('');
        return onAchar(formatarProcessoCnj(numero), vara, upj);
      }
    }
    if (soUpj) return setEstado({ tipo: 'aviso', texto: `O processo é da ${nomeUpj(soUpj)}, mas não encontrei a Vara. Escolha uma entre a ${faixaCurta(soUpj)}.` });
    setEstado({ tipo: 'aviso', texto: falha || `Não encontrei a ${exigeVara ? 'Vara' : 'UPJ'} deste processo. Confira o número ou escolha a Vara${exigeVara ? '' : ' ou a UPJ'}.` });
  };

  const buscando = estado.tipo === 'buscando';
  return (
    <form className={`pz-processo${grande ? ' grande' : ''}`} onSubmit={(e) => {
        e.preventDefault();
        void buscar(texto);
      }}
    >
      <div>
        <input
          className="pu2-entrada"
          aria-label="Número do processo"
          inputMode="numeric"
          autoComplete="off"
          placeholder={grande ? dica : 'Digite o n.º do processo'}
          value={texto}
          onChange={(e) => {
            const novo = formatarProcessoCnj(e.target.value);
            setTexto(novo);
            if (estado.tipo !== 'parada') parar();
            if (exigeVara && novo !== texto && novo.replace(/\D/g, '').length === 20) void buscar(novo);
          }}
        />
        <button type="submit" className="pu2-botao pu2-botao-primario" disabled={buscando}>
          {buscando ? 'Pesquisando…' : 'Pesquisar'}
        </button>
      </div>
      {estado.tipo === 'aviso' && (
        <p className="pz-erro" role="alert">
          {estado.texto}
        </p>
      )}
      {buscando && estado.demorada && (
        <p className="pz-espera" role="status">
          Procurando em outra fonte. Pode levar até 2 minutos.{' '}
          <button type="button" onClick={parar}>
            Parar
          </button>
        </p>
      )}
    </form>
  );
};
