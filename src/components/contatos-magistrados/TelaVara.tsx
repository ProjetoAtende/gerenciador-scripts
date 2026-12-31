/** Contatos da Vara: um cartão por vaga, com o substituto no lugar do titular nos dias de ausência. */
import React, { useState } from 'react';
import { reportar, type Reporte, type Unidade } from '../../services/contatosMagistradosService';
import type { Upj } from '../../types/Prioridades';
import { IconePrazos } from '../prazos-upjs/IconePrazos';
import { Dialogo, faixaCurta, nomeUpj, TituloTela } from '../prazos-upjs/pecas';
import { atendimento, comTratamento, contatoDoSubstituto, dataBr, nomes, nomeVaga, nomeVara, periodo, textoDaVaga, VAGAS, type Cadastro, type CampoExtra, type Vaga } from './contatosRegras';
import { Copiar, Dias, Erro, Linha, Opcoes } from './pecasContatos';

const Contato: React.FC<{ email: string; sala: string; dias: string[]; obs: string; campos: CampoExtra[]; emailDoTitular?: boolean }> = ({ email, sala, dias, obs, campos, emailDoTitular }) => (
  <>
    <Linha icone="email" rotulo={`E-mail do gabinete${emailDoTitular ? ' (do titular)' : ''}`}>
      <b className="ct-email">{email || 'Não informado'}</b>
      {email && <Copiar texto={email} rotulo="Copiar o e-mail" />}
    </Linha>
    <div className="ct-par">
      <Linha icone="sala" rotulo="Sala">
        <b>{sala || 'Não informada'}</b>
      </Linha>
      <Linha icone="calendario" rotulo="Atendimento presencial">
        <Dias dias={dias} />
      </Linha>
    </div>
    {campos.map((c, i) => (
      <Linha key={i} icone="informe" rotulo={c.r}>
        <b>{c.v}</b>
      </Linha>
    ))}
    {obs && (
      <p className="ct-obs">
        <IconePrazos nome="notas" tamanho={15} />
        {obs}
      </p>
    )}
  </>
);

/** Também usado na Nova Anotação do Prioridades. */
export const CartaoVaga: React.FC<{ cadastro: Cadastro; vara: number; vaga: Vaga; hoje: string }> = ({ cadastro, vara, vaga, hoje }) => {
  const { titular: t, substituicao: s, ativos } = atendimento(cadastro, vara, vaga, hoje);
  const proxima = cadastro.substituicoes.filter((x) => x.vara === vara && x.vaga === vaga && x.inicio > hoje).sort((a, b) => a.inicio.localeCompare(b.inicio))[0];
  const varios = ativos.length > 1;
  return (
    <section className={`ct-vaga${varios ? ' larga' : ''}`} aria-label={`${nomeVaga(vaga)} da ${nomeVara(vara)}`}>
      <header>
        <span className="ct-selo">{nomeVaga(vaga)}</span>
        {s && <span className="pu2-etiqueta ct-et-sub">{varios ? 'Substituição múltipla' : 'Substituição'}</span>}
        {!s && t?.responde && <span className="pu2-etiqueta pu2-etiqueta-neutra">Responde pela Vara</span>}
        {t && <Copiar grande texto={textoDaVaga(cadastro, vara, vaga, hoje)} rotulo="Copiar tudo" />}
      </header>
      {!t && !s && <div className="pu2-caixa pu2-caixa-aviso">Contato ainda não cadastrado.</div>}
      {s && (
        <>
          <p className="ct-aus">
            <IconePrazos nome="calendario" tamanho={17} />
            <span>
              <b>{t ? comTratamento(t) : 'Titular'}</b>{' '}
              {s.fim ? (
                <>
                  está ausente até <b>{dataBr(s.fim)}</b>.
                </>
              ) : (
                <>
                  está ausente, <b>sem data de retorno</b>.
                </>
              )}{' '}
              {varios ? 'Respondem pela vaga:' : ativos.length ? 'Responde pela vaga:' : ''}
            </span>
          </p>
          {!ativos.length && <div className="pu2-caixa pu2-caixa-aviso">Não há substituto informado para hoje. Consulte o Gestor.</div>}
          <div className="ct-subs">
            {ativos.map((x, i) => (
              <div key={i} className="ct-pessoa">
                <h3>{comTratamento(x)}</h3>
                {x.crit && <div className="ct-crit">{x.crit}</div>}
                {x.fim && x.fim !== s.fim && <div className="ct-crit">Até {dataBr(x.fim)}</div>}
                <Contato {...contatoDoSubstituto(x, t)} dias={x.dias} obs={x.obs} campos={x.campos} emailDoTitular={x.emailTit} />
              </div>
            ))}
          </div>
        </>
      )}
      {!s && t && (
        <div className="ct-pessoa">
          <h3>{comTratamento(t)}</h3>
          <Contato email={t.email} sala={t.sala} dias={t.dias} obs={t.obs} campos={t.campos} />
        </div>
      )}
      {proxima && (
        <p className="ct-prox">
          <IconePrazos nome="calendario" tamanho={15} />
          <span>
            <b>Próxima substituição:</b> {nomes(proxima.lista)}, {periodo(proxima.inicio, proxima.fim)}.
          </span>
        </p>
      )}
    </section>
  );
};

const O_QUE = ['E-mail', 'Sala', 'Dias presenciais', 'Magistrado(a)', 'Outro'];
const DialogoReportar: React.FC<{ vara: number; onFechar: () => void; onEnviado: () => void }> = ({ vara, onFechar, onEnviado }) => {
  const [vaga, setVaga] = useState<Vaga | 'toda'>('I');
  const [oque, setOque] = useState<string[]>([]);
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const enviar = async () => {
    setOcupado(true);
    setErro(null);
    const r = await reportar(vara, vaga === 'toda' ? null : vaga, oque, texto.trim());
    setOcupado(false);
    if (r.sucesso) onEnviado();
    else setErro(r.erro ?? 'Não foi possível enviar.');
  };
  return (
    <Dialogo titulo={`Reportar: ${nomeVara(vara)}`} ocupado={ocupado} onFechar={onFechar}>
      <span className="pu2-rotulo">Onde está o problema?</span>
      <Opcoes
        rotulo="Onde está o problema"
        opcoes={[
          ['I', 'Titular I'],
          ['II', 'Titular II'],
          ['toda', 'Vara toda'],
        ]}
        valor={vaga}
        onMudar={setVaga}
      />
      <span className="pu2-rotulo ct-sobe">O que está incorreto ou desatualizado?</span>
      <div className="pz-chips" role="group" aria-label="O que está incorreto">
        {O_QUE.map((x) => (
          <button type="button" key={x} className={oque.includes(x) ? 'marcado' : ''} aria-pressed={oque.includes(x)} onClick={() => setOque(oque.includes(x) ? oque.filter((y) => y !== x) : [...oque, x])}>
            {oque.includes(x) && '✓ '}
            {x}
          </button>
        ))}
      </div>
      <label className="pz-observa">
        Explique e, se souber, informe o dado correto
        <textarea className="pu2-entrada" rows={3} maxLength={400} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </label>
      <p className="pu2-ajuda">Escreva só sobre o contato. Não inclua dados das partes nem do processo.</p>
      <Erro texto={erro} />
      <div className="pu2-acoes">
        <button type="button" className="pu2-botao pu2-botao-secundario" disabled={ocupado} onClick={onFechar}>
          Cancelar
        </button>
        <button type="button" className="pu2-botao pu2-botao-primario" disabled={ocupado || !oque.length || texto.trim().length < 5} onClick={() => void enviar()}>
          Enviar ao Gestor
        </button>
      </div>
    </Dialogo>
  );
};

interface Props {
  cadastro: Cadastro;
  vara: number;
  hoje: string;
  upj: Upj | null;
  unidades: Record<string, Unidade>;
  reportes: Reporte[];
  achado: string | null;
  onEditar?: () => void;
  onSubstituir?: () => void;
  onReportado: () => void;
  onVara: (n: number) => void;
  onVoltar: () => void;
}
export const TelaVara: React.FC<Props> = ({ cadastro, vara, hoje, upj, unidades, reportes, achado, onEditar, onSubstituir, onReportado, onVara, onVoltar }) => {
  const [reportando, setReportando] = useState(false);
  const daVara = unidades[`V${vara}`];
  const daUpj = upj ? unidades[upj.codigo] : undefined;
  return (
    <div className="ct-tela">
      <TituloTela
        icone="martelo"
        onVoltar={onVoltar}
        acoes={
          <>
            {onSubstituir && (
              <button type="button" className="pu2-botao pu2-botao-secundario" onClick={onSubstituir}>
                Programar substituição
              </button>
            )}
            {onEditar && (
              <button type="button" className="pu2-botao pu2-botao-primario" onClick={onEditar}>
                Atualizar Contato
              </button>
            )}
          </>
        }
      >
        <em>{nomeVara(vara)}</em>
      </TituloTela>
      {achado && (
        <div className="pu2-caixa pu2-caixa-sucesso pz-achado" role="status">
          {achado}
        </div>
      )}
      {(daVara?.email || daUpj) && (
        <div className="ct-unidade">
          {daVara?.email && (
            <span>
              <small>E-mail da Vara</small>
              <b>{daVara.email}</b>
              <Copiar texto={daVara.email} rotulo="Copiar o e-mail da Vara" />
            </span>
          )}
          {upj && daUpj?.email && (
            <span>
              <small>
                {nomeUpj(upj)} ({faixaCurta(upj)})
              </small>
              <b>{daUpj.email}</b>
              <Copiar texto={daUpj.email} rotulo="Copiar o e-mail da UPJ" />
            </span>
          )}
          {daUpj?.local && (
            <span>
              <small>Local da UPJ</small>
              <b>{daUpj.local}</b>
            </span>
          )}
        </div>
      )}
      <div className="ct-vagas">
        {VAGAS.map((g) => (
          <CartaoVaga key={g} cadastro={cadastro} vara={vara} vaga={g} hoje={hoje} />
        ))}
      </div>
      {reportes
        .filter((r) => r.vara === vara && r.situacao === 'aberto')
        .map((r) => (
          <div key={r.id} className="pu2-caixa pu2-caixa-aviso ct-jarep">
            <b>Já reportado em {dataBr(r.dia)}:</b> {r.oque.join(', ')} ({nomeVaga(r.vaga)}). O Gestor ou Curador vai conferir.
          </div>
        ))}
      <div className="ct-rodape">
        <button type="button" className="pu2-botao pu2-botao-secundario" disabled={vara === 1} onClick={() => onVara(vara - 1)} aria-label="Vara anterior">
          <IconePrazos nome="voltar" tamanho={13} />
          <span className="ct-largo">{vara > 1 ? `${vara - 1}.ª Vara` : 'Início'}</span>
        </button>
        <button type="button" className="pu2-botao ct-reportar" onClick={() => setReportando(true)}>
          <IconePrazos nome="reporte" tamanho={19} />
          Reportar Dados Incorretos ou Atualização Necessária
        </button>
        <button type="button" className="pu2-botao pu2-botao-secundario" disabled={vara === 45} onClick={() => onVara(vara + 1)} aria-label="Próxima Vara">
          <span className="ct-largo">{vara < 45 ? `${vara + 1}.ª Vara` : 'Fim'}</span>
          <IconePrazos nome="avancar" tamanho={13} />
        </button>
      </div>
      {reportando && (
        <DialogoReportar
          vara={vara}
          onFechar={() => setReportando(false)}
          onEnviado={() => {
            setReportando(false);
            onReportado();
          }}
        />
      )}
    </div>
  );
};
