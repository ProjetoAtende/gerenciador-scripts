/** Quadro para preencher os dados de uma pessoa. */
import React, { useState } from 'react';
import { salvarFicha } from '../../services/escalaAtendentesService';
import { Dialogo } from '../prazos-upjs/pecas';
import { DIAS_SEMANA } from './escalaRegras';
import { aniversarioBr, lerAniversario, UPJS_ORIGEM, type Ficha } from './fichaRegras';

interface Props {
  nome: string;
  ficha: Ficha;
  /** Unidades já usadas por outras pessoas, para sugerir. */
  origens: string[];
  onSalvo: () => void;
  onFechar: () => void;
}
export const DialogoFicha: React.FC<Props> = ({ nome, ficha, origens, onSalvo, onFechar }) => {
  const [matricula, setMatricula] = useState(ficha.matricula ?? '');
  const [faz, setFaz] = useState<'' | 'sim' | 'nao'>(ficha.home ? (ficha.home.length ? 'sim' : 'nao') : '');
  const [dias, setDias] = useState<number[]>(ficha.home ?? []);
  const [origem, setOrigem] = useState(ficha.origem ?? '');
  const [aniversario, setAniversario] = useState(aniversarioBr(ficha.aniversario));
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const salvar = async () => {
    const nascimento = lerAniversario(aniversario);
    if (nascimento === undefined) return setErro('Confira o aniversário: use dia e mês (25/08) ou a data completa (25/08/1990).');
    if (faz === 'sim' && !dias.length) return setErro('Marque os dias de home office.');
    setOcupado(true);
    const r = await salvarFicha({ pessoa: ficha.pessoa, matricula: matricula.trim() || null, home: faz === '' ? null : faz === 'nao' ? [] : [...dias].sort(), origem: origem.trim() || null, aniversario: nascimento });
    setOcupado(false);
    if (!r.sucesso) return setErro(r.erro ?? 'Não foi possível salvar.');
    onSalvo();
  };

  return (
    <Dialogo titulo={`Dados de ${nome}`} ocupado={ocupado} onFechar={onFechar}>
      <div className="es-ficha">
        <label>
          Matrícula
          <input className="pu2-entrada" autoComplete="off" maxLength={20} value={matricula} onChange={(e) => setMatricula(e.target.value)} />
        </label>
        <label>
          Unidade de origem
          <input className="pu2-entrada" autoComplete="off" list="es-origens" maxLength={80} placeholder="Escolha a UPJ ou digite a unidade" value={origem} onChange={(e) => setOrigem(e.target.value)} />
          <datalist id="es-origens">
            {[...new Set([...UPJS_ORIGEM, ...origens])].map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </label>
        <label>
          Aniversário
          <input className="pu2-entrada" autoComplete="off" placeholder="25/08 ou 25/08/1990" maxLength={10} value={aniversario} onChange={(e) => setAniversario(e.target.value)} />
        </label>
        <label>
          Faz home office?
          <select className="pu2-selecao" value={faz} onChange={(e) => setFaz(e.target.value as typeof faz)}>
            <option value="">Não informado</option>
            <option value="nao">Não</option>
            <option value="sim">Sim</option>
          </select>
        </label>
        {faz === 'sim' && (
          <fieldset>
            <legend>Dias de home office</legend>
            {[1, 2, 3, 4, 5].map((d) => (
              <label key={d}>
                <input type="checkbox" checked={dias.includes(d)} onChange={() => setDias(dias.includes(d) ? dias.filter((x) => x !== d) : [...dias, d])} />
                {DIAS_SEMANA[d]}
              </label>
            ))}
          </fieldset>
        )}
      </div>
      {erro && (
        <p className="es-erro" role="alert">
          {erro}
        </p>
      )}
      <div className="pu2-acoes">
        <button type="button" className="pu2-botao pu2-botao-secundario" disabled={ocupado} onClick={onFechar}>
          Cancelar
        </button>
        <button type="button" className="pu2-botao pu2-botao-primario" disabled={ocupado} onClick={() => void salvar()}>
          {ocupado ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </Dialogo>
  );
};
