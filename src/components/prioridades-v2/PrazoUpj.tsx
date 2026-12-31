/** Prazo da UPJ (v3, 1.3.1): conferência na Nova Anotação e registro dentro da anotação. */
import React, { useEffect, useState } from 'react';
import { conferirPrazoV2, type ContaPrazoV2, type DadosPrazoV2 } from '../../services/prioridadesV2Service';
import type { AnotacaoPrioridade } from '../../types/Prioridades';
import { dataBr, textoPrazo } from '../prazos-upjs/prazosRegras';
import { Icone } from './Icone';
import type { NomeIcone } from './icones';
import { hojeEmSaoPaulo, nomeProvidencia, providenciasDaCategoria, type ConsultaPrazo } from './prazoConferencia';

const Obrigatorio = () => (
  <span className="obrigatorio" aria-hidden>
    *
  </span>
);
const daPlataforma = (c: ContaPrazoV2) => (c.plat && c.plat !== 'Geral' ? ` (${c.plat})` : '');

const Quadro: React.FC<{ cor: 'erro' | 'sucesso' | 'aviso'; icone: NomeIcone; titulo: string; children: React.ReactNode }> = ({ cor, icone, titulo, children }) => (
  <div className={`pu2-caixa pu2-caixa-${cor}`} role="status">
    <div className="pu2-caixa-titulo">
      <Icone nome={icone} tamanho={20} />
      {titulo}
    </div>
    {children}
  </div>
);

const Comparacao: React.FC<{ c: ContaPrazoV2; upj: string }> = ({ c, upj }) => (
  <dl className="pu2-cprazo-comparacao">
    <div>
      <dt>Entrada deste processo na fila</dt>
      <dd>{dataBr(c.entrada ?? '')}</dd>
    </div>
    <div>
      <dt>
        Prazo informado pela {upj}
        {daPlataforma(c)}
      </dt>
      <dd>{c.prazo && textoPrazo(c.prazo)}</dd>
      <dd className="nota">informado em {dataBr(c.dia ?? '')}</dd>
    </div>
  </dl>
);

const Resultado: React.FC<{ c: ContaPrazoV2; upj: string; children: React.ReactNode }> = ({ c, upj, children }) => {
  const informou = c.prazo && `A ${upj} informou “${textoPrazo(c.prazo)}” em ${dataBr(c.dia ?? '')}.`;
  switch (c.e) {
    case 'dentro':
      return (
        <Quadro cor="erro" icone="alerta" titulo="A UPJ ainda está dentro do prazo informado">
          <Comparacao c={c} upj={upj} />
          <p>Este processo entrou na fila no período que a UPJ está cumprindo, ou depois dele. Oriente o(a) solicitante a aguardar: a anotação não segue com este tipo.</p>
          {children}
        </Quadro>
      );
    case 'passou':
      return (
        <Quadro cor="sucesso" icone="check" titulo="O prazo informado já passou: você pode seguir">
          <Comparacao c={c} upj={upj} />
          <p>
            Este processo entrou na fila <strong>{c.dias === 1 ? '1 dia antes' : `${c.dias} dias antes`}</strong> da data que a UPJ informou. Estes dados vão junto com a anotação.
          </p>
        </Quadro>
      );
    case 'velho':
      return (
        <Quadro cor="aviso" icone="aviso" titulo="O prazo informado pode ter mudado">
          <Comparacao c={c} upj={upj} />
          <p>A UPJ informou este prazo há {c.dias_informe} dias. Por essa data, o processo ainda estaria dentro do prazo. Confirme com a UPJ antes de enviar. Você pode seguir.</p>
        </Quadro>
      );
    case 'gabinete':
      return (
        <Quadro cor="erro" icone="alerta" titulo="Esta providência é feita pelo Gabinete">
          <p>{informou} Oriente o contato com o Gabinete: use “Ver os contatos da Vara”, no quadro do processo.</p>
          {children}
        </Quadro>
      );
    case 'texto':
      return (
        <Quadro cor="aviso" icone="aviso" titulo="Sem data para comparar">
          <p>{informou} Confirme com a UPJ antes de enviar. Você pode seguir.</p>
        </Quadro>
      );
    case 'sem':
    case 'outra':
      return (
        <Quadro cor="aviso" icone="aviso" titulo="Sem prazo informado para comparar">
          <p>
            {c.e === 'outra' ? 'As UPJs não informam prazo para esta providência.' : `A ${upj} ainda não informou um prazo que sirva para este caso.`} Confirme com a UPJ antes de enviar. Você pode seguir.
          </p>
        </Quadro>
      );
    default:
      return null;
  }
};

interface Props {
  dados: DadosPrazoV2;
  onMudar: (d: DadosPrazoV2) => void;
  consulta: ConsultaPrazo;
  categoria: string;
  upj: string;
  souGestor: boolean;
  onOutroTipo: () => void;
}
export const ConferirPrazo: React.FC<Props> = ({ dados, onMudar, consulta, categoria, upj, souGestor, onOutroTipo }) => {
  const { conta, conferindo, falhou, conferir } = consulta;
  const hoje = hojeEmSaoPaulo();
  // Outra resposta pede outra justificativa.
  const mudar = (p: Partial<DadosPrazoV2>) => onMudar({ ...dados, excecao: null, ...p });
  const semData = dados.item === 'outra' || (conta !== null && ['gabinete', 'texto', 'sem', 'outra'].includes(conta.e));
  const futura = dados.entrada > hoje;
  return (
    <section className="pu2-cprazo" aria-label="Conferência do prazo da UPJ" aria-busy={conferindo}>
      <div className="pu2-cprazo-campos">
        <div className="pu2-campo">
          <label htmlFor="pu2-cprazo-item" className="pu2-rotulo">
            Providência <Obrigatorio />
          </label>
          <select id="pu2-cprazo-item" className="pu2-selecao" value={dados.item} onChange={(e) => mudar({ item: e.target.value, tipo: null })}>
            <option value="">Selecione…</option>
            {providenciasDaCategoria(categoria).map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
                {p.ajuda && ` (${p.ajuda})`}
              </option>
            ))}
          </select>
        </div>
        {conta?.tipos && (
          <div className="pu2-campo">
            <label htmlFor="pu2-cprazo-tipo" className="pu2-rotulo">
              Qual destes? <Obrigatorio />
            </label>
            <select id="pu2-cprazo-tipo" className="pu2-selecao" value={dados.tipo ?? '?'} onChange={(e) => mudar({ tipo: e.target.value === '?' ? null : e.target.value })}>
              <option value="?">Selecione…</option>
              {conta.tipos.map((t) => (
                <option key={t} value={t}>
                  {t || 'Demais casos'}
                </option>
              ))}
              {!conta.tipos.includes('') && <option value="*">Nenhum destes</option>}
            </select>
            <p className="pu2-ajuda">A UPJ informou um prazo para cada um.</p>
          </div>
        )}
        {!semData && (
          <div className="pu2-campo">
            <label htmlFor="pu2-cprazo-entrada" className="pu2-rotulo">
              Entrada na fila ou localizador <Obrigatorio />
            </label>
            <input
              id="pu2-cprazo-entrada"
              type="date"
              className="pu2-entrada"
              max={hoje}
              value={dados.entrada}
              aria-invalid={futura}
              aria-describedby="pu2-cprazo-ajuda"
              onChange={(e) => mudar({ entrada: e.target.value })}
            />
          </div>
        )}
      </div>
      {!semData && (
        <p id="pu2-cprazo-ajuda" className={`pu2-ajuda${futura ? ' pu2-cprazo-erro' : ''}`}>
          {futura
            ? 'A data não pode ser futura.'
            : 'Dia em que o processo entrou na fila (SAJ) ou no localizador (Eproc) desta providência. O aplicativo compara com o prazo informado pela UPJ.'}
        </p>
      )}
      {falhou && (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          Não foi possível consultar o prazo da UPJ.
          <div className="pu2-cprazo-acoes">
            <button type="button" className="pu2-botao pu2-botao-secundario" onClick={conferir}>
              Tentar de novo
            </button>
          </div>
        </div>
      )}
      {conta && !falhou && !(futura && !semData) && (
        <Resultado c={conta} upj={upj}>
          {souGestor && dados.excecao !== null ? (
            <div className="pu2-campo pu2-cprazo-excecao">
              <label htmlFor="pu2-cprazo-excecao" className="pu2-rotulo">
                Por que enviar mesmo assim? <Obrigatorio />
              </label>
              <textarea
                id="pu2-cprazo-excecao"
                className="pu2-area"
                rows={2}
                value={dados.excecao}
                onChange={(e) => onMudar({ ...dados, excecao: e.target.value })}
                placeholder="Ex.: combinado com a Coordenação da UPJ"
              />
              <p className="pu2-ajuda">A justificativa fica na anotação, só para o TJSP Atende.</p>
            </div>
          ) : (
            <div className="pu2-cprazo-acoes">
              <button type="button" className="pu2-botao pu2-botao-secundario" onClick={onOutroTipo}>
                Escolher outro tipo
              </button>
              {souGestor && (
                <button type="button" className="pu2-botao pu2-botao-secundario" onClick={() => onMudar({ ...dados, excecao: '' })}>
                  Enviar mesmo assim
                </button>
              )}
            </div>
          )}
        </Resultado>
      )}
    </section>
  );
};

/* ── Dentro da anotação ────────────────────────────────────────────── */

/** Antes de ir à UPJ, vale saber se ela já informou prazo mais novo. */
const ANTES_DO_ENVIO = ['gestor-conferencia', 'gestor-devolvida', 'gestor-retida'];

export function textoHoje(envio: ContaPrazoV2, agora: ContaPrazoV2): string {
  if (agora.dia === envio.dia && JSON.stringify(agora.prazo ?? null) === JSON.stringify(envio.prazo ?? null)) return 'A UPJ não informou prazo mais novo desde o envio.';
  if (!agora.prazo) return 'O prazo informado pela UPJ mudou. Confira no Prazos das UPJs.';
  const dentro = agora.e === 'dentro' || agora.e === 'velho' ? ' Por este prazo, o processo ainda está dentro do prazo.' : '';
  return `A UPJ informou ${textoPrazo(agora.prazo)}${daPlataforma(agora)} em ${dataBr(agora.dia ?? '')}.${dentro}`;
}

/** Linhas do bloco "Prazo da UPJ"; nulo quando não há o que mostrar para a pessoa. */
export function usePrazoRegistrado(a: AnotacaoPrioridade, visaoUpj: boolean): { rotulo: string; texto: string }[] | null {
  const envio = a.prazo_upj ?? null;
  const { upj_id, plataforma } = a;
  const comparar = !visaoUpj && envio !== null && envio.e !== 'outra' && ANTES_DO_ENVIO.includes(a.status);
  const [agora, setAgora] = useState<ContaPrazoV2 | null>(null);
  useEffect(() => {
    setAgora(null);
    if (!comparar || !envio || !upj_id) return;
    let ativo = true;
    void conferirPrazoV2(upj_id, plataforma, { item: envio.item, tipo: envio.tipo ?? null, entrada: envio.entrada ?? '' }).then((c) => {
      if (ativo) setAgora(c);
    });
    return () => {
      ativo = false;
    };
    // `envio` vem do banco e só muda com a anotação.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id, a.atualizado_em, comparar, upj_id, plataforma]);

  if (!envio || (visaoUpj && !envio.prazo)) return null;
  const tipo = envio.tipo && envio.tipo !== '*' ? ` (${envio.tipo})` : '';
  const linhas = [{ rotulo: 'Providência', texto: nomeProvidencia(envio.item) + tipo }];
  if (envio.entrada) linhas.push({ rotulo: 'Entrada na fila ou localizador', texto: dataBr(envio.entrada) });
  linhas.push({
    rotulo: 'Prazo informado pela UPJ',
    texto: envio.prazo ? `${textoPrazo(envio.prazo)}${daPlataforma(envio)}, informado em ${dataBr(envio.dia ?? '')}` : 'Sem prazo informado para comparar',
  });
  if (!visaoUpj && a.prazo_excecao) {
    linhas.push({ rotulo: envio.e === 'gabinete' ? 'Enviada pelo Gestor, embora feita pelo Gabinete' : 'Enviada pelo Gestor com a UPJ dentro do prazo', texto: a.prazo_excecao });
  }
  if (agora) linhas.push({ rotulo: 'Hoje', texto: textoHoje(envio, agora) });
  return linhas;
}
