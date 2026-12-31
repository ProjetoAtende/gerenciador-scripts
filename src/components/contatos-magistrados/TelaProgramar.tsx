/** Programar (ou alterar) uma substituição: quem se ausenta, quando, e quem responde. */
import React, { useEffect, useMemo, useState } from 'react';
import { salvarSubstituicao } from '../../services/contatosMagistradosService';
import { IconePrazos } from '../prazos-upjs/IconePrazos';
import { TituloTela } from '../prazos-upjs/pecas';
import {
  comTratamento, dataBr, diaSemSubstituto, erroDaSubstituicao, limparSubstituto, somarDias, substitutoVazio, titularNoDia, VAGAS, VARAS,
  type Cadastro, type FormularioSubstituicao, type Substituicao, type Substituto, type Tratamento,
} from './contatosRegras';
import { lerRascunho, limparRascunho, salvarRascunho } from './contatosSessao';
import { AvisoRascunho, BotoesDias, Caixa, CamposExtras, Erro, EscolhaTratamento, EscolhaVara, OPCOES_VAGA, Opcoes } from './pecasContatos';

interface Props {
  usuarioId: string;
  cadastro: Cadastro;
  /** Nula = nova. */
  atual: Substituicao | null;
  vara: number;
  hoje: string;
  onSalvo: (vara: number, mensagem: string) => void;
  onVoltar: () => void;
}
type Formulario = FormularioSubstituicao & { multipla: boolean };

const inicial = (atual: Substituicao | null, vara: number): Formulario =>
  atual
    ? { vara: atual.vara, vaga: atual.vaga, inicio: atual.inicio, fim: atual.fim, semTermino: !atual.fim, lista: atual.lista, multipla: atual.lista.length > 1 || Boolean(atual.lista[0]?.ini || atual.lista[0]?.fim) }
    : { vara, vaga: 'I', inicio: '', fim: '', semTermino: false, lista: [substitutoVazio()], multipla: false };

export const TelaProgramar: React.FC<Props> = ({ usuarioId, cadastro, atual, vara, hoje, onSalvo, onVoltar }) => {
  const chave = `programar:${atual?.id ?? 'nova'}`;
  const comeco = useMemo(() => inicial(atual, vara), []); // eslint-disable-line react-hooks/exhaustive-deps
  const guardado = useMemo(() => lerRascunho<Formulario>(usuarioId, chave), [usuarioId, chave]);
  const [f, setF] = useState<Formulario>(guardado ?? comeco);
  const [recuperado, setRecuperado] = useState(Boolean(guardado));
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const mexeu = JSON.stringify({ ...f, vara: 0, vaga: '' }) !== JSON.stringify({ ...comeco, vara: 0, vaga: '' });
  useEffect(() => {
    if (mexeu) salvarRascunho(usuarioId, chave, f);
    else limparRascunho(chave);
  }, [mexeu, usuarioId, chave, f]);

  const mudar = (parte: Partial<Formulario>) => setF((x) => ({ ...x, ...parte }));
  const mudarSubstituto = (i: number, parte: Partial<Substituto>) => setF((x) => ({ ...x, lista: x.lista.map((s, k) => (k === i ? { ...s, ...parte } : s)) }));
  const titular = titularNoDia(cadastro, f.vara, f.vaga, f.inicio || hoje);

  // Quem já está no cadastro: escolher o nome preenche os outros dados.
  const conhecidos = useMemo(() => {
    const m = new Map<string, { trat: Tratamento; email: string; sala: string; dias: string[] }>();
    cadastro.substituicoes.forEach((s) => s.lista.forEach((x) => m.set(x.nome, x)));
    VARAS.forEach((n) =>
      VAGAS.forEach((g) => {
        const t = titularNoDia(cadastro, n, g, hoje);
        if (t) m.set(t.nome, t);
      }),
    );
    return m;
  }, [cadastro, hoje]);
  const escolherNome = (i: number, nome: string) => {
    const c = conhecidos.get(nome);
    mudarSubstituto(i, c ? { nome, trat: c.trat, email: c.email, sala: c.sala, dias: c.dias } : { nome });
  };

  // Fora da substituição múltipla, vale só o primeiro, pelo período todo.
  const valendo: FormularioSubstituicao = { ...f, lista: f.multipla ? f.lista : f.lista.slice(0, 1).map((s) => ({ ...s, crit: '', ini: '', fim: '' })) };
  const fim = f.semTermino ? '' : f.fim;
  const falta = erroDaSubstituicao(cadastro, valendo, atual?.id ?? null);
  const vao = falta ? '' : diaSemSubstituto(valendo);

  const salvar = async () => {
    setOcupado(true);
    setErro(null);
    const r = await salvarSubstituicao(atual?.id ?? null, f.vara, f.vaga, f.inicio, fim, valendo.lista.map(limparSubstituto));
    setOcupado(false);
    if (!r.sucesso) return setErro(r.erro ?? 'Não foi possível salvar.');
    limparRascunho(chave);
    onSalvo(f.vara, f.inicio > hoje ? `Substituição programada. Entra em vigor sozinha em ${dataBr(f.inicio)}.` : fim && fim < hoje ? 'Substituição registrada no histórico.' : 'Substituição em vigor.');
  };

  return (
    <div className="ct-tela">
      <TituloTela icone="calendario" onVoltar={onVoltar}>
        {atual ? 'Alterar substituição' : 'Programar substituição'}
      </TituloTela>
      {recuperado && (
        <AvisoRascunho
          onDescartar={() => {
            setF(comeco);
            setRecuperado(false);
          }}
        />
      )}
      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo">1. Quem se ausenta</h3>
        <div className="pu2-bloco">
          <div className="ct-quem">
            <EscolhaVara vara={f.vara} travada={Boolean(atual)} onMudar={(n) => mudar({ vara: n })} />
            <div className="ct-cx">
              <span>Vaga</span>
              <Opcoes rotulo="Vaga" opcoes={OPCOES_VAGA} valor={f.vaga} travado={Boolean(atual)} onMudar={(vaga) => mudar({ vaga })} />
            </div>
            <div className="ct-cx">
              <span>{titular?.responde ? 'Responde pela Vara' : 'Titular'}</span>
              <b className="ct-tit">{titular ? comTratamento(titular) : 'Não cadastrado'}</b>
            </div>
          </div>
          <div className="ct-quem">
            <Caixa rotulo="Início">
              <input type="date" className="pu2-entrada" value={f.inicio} onChange={(e) => mudar({ inicio: e.target.value })} />
            </Caixa>
            <Caixa rotulo="Término">
              <input type="date" className="pu2-entrada" min={f.inicio} disabled={f.semTermino} value={fim} onChange={(e) => mudar({ fim: e.target.value })} />
            </Caixa>
            <label className="pu2-marcacao ct-marca">
              <input type="checkbox" checked={f.semTermino} onChange={(e) => mudar({ semTermino: e.target.checked })} />
              Sem data de término
            </label>
          </div>
        </div>
      </section>
      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo">2. Quem responde</h3>
        <label className="pu2-marcacao">
          <input type="checkbox" checked={f.multipla} onChange={(e) => mudar({ multipla: e.target.checked, lista: e.target.checked && f.lista.length < 2 ? [...f.lista, substitutoVazio()] : f.lista })} />
          Substituição múltipla (mais de um Juiz substituto)
        </label>
        <datalist id="ct-nomes">
          {[...conhecidos.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <div className={f.multipla ? 'ct-form2' : ''}>
          {(f.multipla ? f.lista : f.lista.slice(0, 1)).map((s, i) => {
            const de = f.multipla ? `Substituto ${i + 1}` : 'Substituto';
            return (
              <div key={i} className="pu2-bloco ct-form" role="group" aria-label={de}>
                <header>
                  <span className="ct-selo">{de}</span>
                  {f.multipla && f.lista.length > 1 && (
                    <button type="button" className="pz-botao-leve" aria-label={`Remover: ${de}`} onClick={() => mudar({ lista: f.lista.filter((_, k) => k !== i) })}>
                      Remover
                    </button>
                  )}
                </header>
                <div className="ct-nome">
                  <EscolhaTratamento valor={s.trat} de={de} onMudar={(trat) => mudarSubstituto(i, { trat })} />
                  <Caixa rotulo="Magistrado(a)">
                    <input className="pu2-entrada" aria-label={`Magistrado(a): ${de}`} list="ct-nomes" autoComplete="off" maxLength={120} placeholder="Digite o nome" value={s.nome} onChange={(e) => escolherNome(i, e.target.value)} />
                  </Caixa>
                </div>
                {(
                  [
                    ['emailTit', 'email', 'E-mail que o Atendente deve ver', titular?.email, 120],
                    ['salaTit', 'sala', 'Sala', titular?.sala, 40],
                  ] as const
                ).map(([doTitular, campo, rotulo, valorTitular, maximo]) => (
                  <div key={campo} className="ct-cx">
                    <span>{rotulo}</span>
                    <Opcoes
                      rotulo={`${rotulo}: ${de}`}
                      opcoes={[
                        ['titular', 'Do titular'],
                        ['substituto', 'Do substituto'],
                      ]}
                      valor={s[doTitular] ? 'titular' : 'substituto'}
                      onMudar={(v) => mudarSubstituto(i, { [doTitular]: v === 'titular' })}
                    />
                    {s[doTitular] ? (
                      <small className="ct-herda">{valorTitular || 'Não informado no cadastro do titular'}</small>
                    ) : (
                      <input className="pu2-entrada" aria-label={`${rotulo}, do substituto: ${de}`} maxLength={maximo} value={s[campo]} onChange={(e) => mudarSubstituto(i, { [campo]: e.target.value })} />
                    )}
                  </div>
                ))}
                <BotoesDias dias={s.dias} de={de} onMudar={(dias) => mudarSubstituto(i, { dias })} />
                {f.multipla && (
                  <>
                    <Caixa rotulo="Divisão do trabalho (opcional; sai no PDF)">
                      <input className="pu2-entrada" aria-label={`Divisão do trabalho: ${de}`} placeholder="Ex.: processos de final 0 a 4" maxLength={80} value={s.crit} onChange={(e) => mudarSubstituto(i, { crit: e.target.value })} />
                    </Caixa>
                    <div className="ct-nome ct-per">
                      <Caixa rotulo="Início, se for diferente">
                        <input type="date" className="pu2-entrada" aria-label={`Início próprio: ${de}`} min={f.inicio} max={fim} value={s.ini} onChange={(e) => mudarSubstituto(i, { ini: e.target.value })} />
                      </Caixa>
                      <Caixa rotulo="Término, se for diferente">
                        <input type="date" className="pu2-entrada" aria-label={`Término próprio: ${de}`} min={f.inicio} max={fim} value={s.fim} onChange={(e) => mudarSubstituto(i, { fim: e.target.value })} />
                      </Caixa>
                    </div>
                  </>
                )}
                <Caixa rotulo="Observações">
                  <textarea className="pu2-entrada" aria-label={`Observações: ${de}`} rows={2} maxLength={300} value={s.obs} onChange={(e) => mudarSubstituto(i, { obs: e.target.value })} />
                </Caixa>
                <CamposExtras campos={s.campos} de={de} onMudar={(campos) => mudarSubstituto(i, { campos })} />
              </div>
            );
          })}
        </div>
        {f.multipla && f.lista.length < 10 && (
          <button type="button" className="pz-botao-leve ct-mais" onClick={() => mudar({ lista: [...f.lista, substitutoVazio()] })}>
            <IconePrazos nome="mais" tamanho={14} />
            Incluir outro substituto
          </button>
        )}
      </section>
      {vao && <div className="pu2-caixa pu2-caixa-aviso">Nenhum substituto cobre o dia {dataBr(vao)}. Você pode salvar assim, mas o cartão avisará que falta o substituto.</div>}
      <Erro texto={erro} />
      <div className="pz-pe">
        <span>
          {falta ? (
            <em>{falta}</em>
          ) : fim && fim < hoje ? (
            'Período já encerrado: fica só no histórico.'
          ) : (
            <>
              {f.inicio <= hoje ? (atual ? 'A alteração vale ao salvar' : 'Entra em vigor ao salvar') : `Entra em vigor sozinha em ${dataBr(f.inicio)}`}
              {fim ? `. O titular volta em ${dataBr(somarDias(fim, 1))}.` : ', até você informar o término.'}
            </>
          )}
        </span>
        <button type="button" className="pu2-botao pu2-botao-primario" disabled={ocupado || Boolean(falta)} onClick={() => void salvar()}>
          {ocupado ? 'Salvando…' : 'Salvar substituição'}
        </button>
      </div>
    </div>
  );
};
