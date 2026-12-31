/** Atualizar Contato: muda os dados do titular, hoje ou a partir de um dia futuro. */
import React, { useEffect, useMemo, useState } from 'react';
import { atualizarContato, cancelarAlteracao } from '../../services/contatosMagistradosService';
import { IconePrazos } from '../prazos-upjs/IconePrazos';
import { Dialogo, TituloTela } from '../prazos-upjs/pecas';
import { campoPelaMetade, comparar, dataBr, emailValido, nomeVaga, nomeVara, titularNoDia, titularVazio, VAGAS, type Alteracao, type Cadastro, type Titular, type Vaga } from './contatosRegras';
import { lerRascunho, limparRascunho, salvarRascunho } from './contatosSessao';
import { AvisoRascunho, BotoesDias, Caixa, CamposExtras, Erro, EscolhaTratamento, EscolhaVara } from './pecasContatos';

interface Props {
  usuarioId: string;
  cadastro: Cadastro;
  vara: number;
  hoje: string;
  reporteId: number | null;
  onVara: (n: number) => void;
  onSubstituir: () => void;
  onSalvo: (mensagem: string) => void;
  /** Uma alteração agendada foi cancelada: recarregar. */
  onRecarregar: () => void;
  onVoltar: () => void;
}
/** Só o que a pessoa mexeu: o resto acompanha o cadastro, mesmo se a data mudar. */
type Edicoes = Record<Vaga, Partial<Titular>>;
interface Rascunho {
  edicoes: Edicoes;
  inicio: string;
}
const SEM_EDICOES: Edicoes = { I: {}, II: {} };

export const TelaAtualizar: React.FC<Props> = (props) => (
  <div className="ct-tela">
    <TituloTela icone="lapis" onVoltar={props.onVoltar}>
      Atualizar Contato
    </TituloTela>
    {/* A chave zera o formulário ao trocar de Vara: nada passa de uma para outra. */}
    <Formulario key={props.vara} {...props} />
  </div>
);

const Formulario: React.FC<Props> = ({ usuarioId, cadastro, vara, hoje, reporteId, onVara, onSubstituir, onSalvo, onRecarregar }) => {
  const chave = `atualizar:${vara}`;
  const guardado = useMemo(() => lerRascunho<Rascunho>(usuarioId, chave), [usuarioId, chave]);
  const [edicoes, setEdicoes] = useState<Edicoes>(guardado?.edicoes ?? SEM_EDICOES);
  const [inicio, setInicio] = useState(guardado?.inicio ?? '');
  const [recuperado, setRecuperado] = useState(Boolean(guardado));
  const [conferindo, setConferindo] = useState(false);
  const [cancelar, setCancelar] = useState<Alteracao | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const mexeu = VAGAS.some((g) => Object.keys(edicoes[g]).length > 0);
  useEffect(() => {
    if (mexeu) salvarRascunho<Rascunho>(usuarioId, chave, { edicoes, inicio });
    else limparRascunho(chave);
  }, [mexeu, usuarioId, chave, edicoes, inicio]);

  const quando = inicio > hoje ? inicio : hoje;
  const antes = Object.fromEntries(VAGAS.map((g) => [g, titularNoDia(cadastro, vara, g, quando) ?? titularVazio()])) as Record<Vaga, Titular>;
  const agora = Object.fromEntries(VAGAS.map((g) => [g, { ...antes[g], ...edicoes[g] }])) as Record<Vaga, Titular>;
  const comparacao = VAGAS.map((g) => ({ vaga: g, ...comparar(g, antes[g], agora[g]) })).filter((x) => x.mudancas.length > 0);
  const mudancas = comparacao.flatMap((x) => x.mudancas);
  // Só cobra das vagas que mudaram: uma pendência antiga não impede corrigir a outra.
  const errada = comparacao.map((x) => x.vaga).find((g) => agora[g].nome.trim().length < 3 || !emailValido(agora[g].email) || campoPelaMetade(agora[g].campos));
  const motivo = errada && (agora[errada].nome.trim().length < 3 || !emailValido(agora[errada].email) ? 'Confira o nome e o e-mail' : 'Complete os campos personalizados');
  const agendadas = cadastro.alteracoes.filter((a) => a.vara === vara && a.inicio > hoje);

  const salvar = async () => {
    setOcupado(true);
    setErro(null);
    const r = await atualizarContato(vara, quando, Object.fromEntries(comparacao.map((x) => [x.vaga, x.dados])), reporteId);
    setOcupado(false);
    if (!r.sucesso) return setErro(r.erro ?? 'Não foi possível salvar.');
    limparRascunho(chave);
    onSalvo((quando > hoje ? `A alteração entra em vigor em ${dataBr(quando)}.` : 'Contato atualizado.') + (reporteId ? ' O erro reportado foi marcado como corrigido.' : ''));
  };
  const confirmarCancelamento = async () => {
    if (!cancelar) return;
    setOcupado(true);
    setErro(null);
    const r = await cancelarAlteracao(cancelar.id);
    setOcupado(false);
    if (!r.sucesso) return setErro(r.erro ?? 'Não foi possível cancelar.');
    setCancelar(null);
    onRecarregar();
  };

  return (
    <>
      {recuperado && (
        <AvisoRascunho
          onDescartar={() => {
            setEdicoes(SEM_EDICOES);
            setInicio('');
            setRecuperado(false);
          }}
        />
      )}
      <div className="pu2-bloco ct-escolha">
        <EscolhaVara vara={vara} onMudar={onVara} />
        <Caixa rotulo="Começa a valer em">
          <input type="date" className="pu2-entrada" min={hoje} value={quando} onChange={(e) => setInicio(e.target.value)} />
        </Caixa>
        <div className="ct-dica">
          <b>É só uma ausência temporária?</b>
          <button type="button" className="pz-botao-leve" onClick={onSubstituir}>
            <IconePrazos nome="calendario" tamanho={15} />
            Programar substituição
          </button>
        </div>
      </div>
      {agendadas.map((a) => (
        <div key={a.id} className="pu2-caixa pu2-caixa-aviso ct-rascunho">
          <span>
            <b>Já agendado para {dataBr(a.inicio)}</b> ({nomeVaga(a.vaga)}):{' '}
            {comparar(a.vaga, { ...titularVazio(), responde: a.dados.responde === false }, { ...titularVazio(), ...a.dados })
              .mudancas.map((m) => `${m.rotulo}: ${m.agora}`)
              .join('; ') || 'dados apagados'}
            .
          </span>
          <button type="button" className="pz-botao-leve" onClick={() => setCancelar(a)}>
            Cancelar o agendamento
          </button>
        </div>
      ))}
      <div className="ct-form2">
        {VAGAS.map((g) => {
          const v = agora[g];
          const de = nomeVaga(g);
          const mudar = (parte: Partial<Titular>) => setEdicoes((e) => ({ ...e, [g]: { ...e[g], ...parte } }));
          return (
            <section key={g} className="pu2-bloco ct-form" aria-label={de}>
              <header>
                <span className="ct-selo">{de}</span>
              </header>
              <div className="ct-nome">
                <EscolhaTratamento valor={v.trat} de={de} onMudar={(trat) => mudar({ trat })} />
                <Caixa rotulo="Magistrado(a)">
                  <input className="pu2-entrada" aria-label={`Magistrado(a): ${de}`} maxLength={120} value={v.nome} onChange={(e) => mudar({ nome: e.target.value })} />
                </Caixa>
              </div>
              <label className="pu2-marcacao ct-marca">
                <input type="checkbox" checked={v.responde} onChange={(e) => mudar({ responde: e.target.checked })} />
                Vaga sem titular: esta pessoa responde pela Vara
              </label>
              <Caixa rotulo="E-mail do gabinete">
                <input className="pu2-entrada" type="email" aria-label={`E-mail do gabinete: ${de}`} maxLength={120} value={v.email} aria-invalid={!emailValido(v.email)} onChange={(e) => mudar({ email: e.target.value })} />
              </Caixa>
              {v.email && !emailValido(v.email) && (
                <p className="pz-erro" role="alert">
                  Confira o e-mail.
                </p>
              )}
              <Caixa rotulo="Sala">
                <input className="pu2-entrada" aria-label={`Sala: ${de}`} maxLength={40} value={v.sala} onChange={(e) => mudar({ sala: e.target.value })} />
              </Caixa>
              <BotoesDias dias={v.dias} de={de} onMudar={(dias) => mudar({ dias })} />
              <Caixa rotulo="Observações">
                <textarea className="pu2-entrada" aria-label={`Observações: ${de}`} rows={2} maxLength={300} value={v.obs} onChange={(e) => mudar({ obs: e.target.value })} />
              </Caixa>
              <CamposExtras campos={v.campos} de={de} onMudar={(campos) => mudar({ campos })} />
            </section>
          );
        })}
      </div>
      <div className="pz-pe">
        <span>
          {errada ? (
            <em>
              {motivo} do {nomeVaga(errada)}.
            </em>
          ) : mudancas.length ? (
            `${mudancas.length} ${mudancas.length > 1 ? 'dados alterados' : 'dado alterado'}`
          ) : (
            'Altere só o que mudou.'
          )}
        </span>
        <button type="button" className="pu2-botao pu2-botao-primario" disabled={!mudancas.length || Boolean(errada)} onClick={() => setConferindo(true)}>
          Revisar e salvar
        </button>
      </div>
      {conferindo && (
        <Dialogo titulo={`Confira: ${nomeVara(vara)}`} largo ocupado={ocupado} onFechar={() => setConferindo(false)}>
          <p>
            {quando > hoje ? (
              <>
                As alterações passam a valer em <b>{dataBr(quando)}</b>. Até lá, os Atendentes veem os dados atuais.
              </>
            ) : (
              <>
                As alterações passam a valer <b>agora</b>.
              </>
            )}
          </p>
          <div className="pu2-tabela-moldura">
            <table className="pu2-tabela">
              <thead>
                <tr>
                  <th>Dado</th>
                  <th>Antes</th>
                  <th>Agora</th>
                </tr>
              </thead>
              <tbody>
                {mudancas.map((m) => (
                  <tr key={m.vaga + m.rotulo}>
                    <td>
                      {nomeVaga(m.vaga)}: {m.rotulo}
                    </td>
                    <td>{m.antes}</td>
                    <td>
                      <b>{m.agora}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Erro texto={erro} />
          <div className="pu2-acoes">
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={ocupado} onClick={() => setConferindo(false)}>
              Voltar e corrigir
            </button>
            <button type="button" className="pu2-botao pu2-botao-primario" disabled={ocupado} onClick={() => void salvar()}>
              {ocupado ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </Dialogo>
      )}
      {cancelar && (
        <Dialogo titulo="Cancelar o agendamento?" ocupado={ocupado} onFechar={() => setCancelar(null)}>
          <p>
            A alteração do {nomeVaga(cancelar.vaga)}, marcada para {dataBr(cancelar.inicio)}, não entrará em vigor. O registro continua no Histórico.
          </p>
          <Erro texto={erro} />
          <div className="pu2-acoes">
            <button type="button" className="pu2-botao pu2-botao-secundario" disabled={ocupado} onClick={() => setCancelar(null)}>
              Voltar
            </button>
            <button type="button" className="pu2-botao pu2-botao-primario" disabled={ocupado} onClick={() => void confirmarCancelamento()}>
              Confirmar
            </button>
          </div>
        </Dialogo>
      )}
    </>
  );
};
