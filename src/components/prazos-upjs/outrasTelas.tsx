/** Log de Acessos (só o Gestor) e Créditos. */
import React, { useEffect, useState } from 'react';
import { listarAcessos } from '../../services/prazosUpjsService';
import { CREDITOS_ICONES } from '../prioridades-v2/icones';
import { TituloTela } from './pecas';

interface Acesso {
  id: number;
  nome: string;
  email: string;
  papel: string;
  criado_em: string;
}
const PAPEL_LOG: Record<string, string> = {
  gestor: 'Gestor(a)',
  curador: 'Curador(a)',
  atendente: 'Atendente',
  coordenador: 'Coordenador(a)',
  informante: 'Informante',
  upj: 'Consulta (UPJ)',
  consulta: 'Consulta',
};
const quando = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

/** `listar`: outro aplicativo com o mesmo log (função fixa, fora do componente). */
export const LogPrazos: React.FC<{ onVoltar: () => void; listar?: () => Promise<Acesso[] | null> }> = ({ onVoltar, listar = listarAcessos }) => {
  const [linhas, setLinhas] = useState<Acesso[] | null | 'erro'>(null);
  useEffect(() => {
    let ativo = true;
    void listar().then((r) => ativo && setLinhas(r ?? 'erro'));
    return () => {
      ativo = false;
    };
  }, [listar]);
  return (
    <div>
      <TituloTela icone="log-acessos" onVoltar={onVoltar}>
        Log de Acessos
      </TituloTela>
      <p className="pu2-subtitulo">Quem abriu este aplicativo, e quando (os 200 mais recentes). Os registros são guardados por 12 meses.</p>
      {linhas === 'erro' ? (
        <div className="pu2-caixa pu2-caixa-erro" role="alert">
          Não foi possível carregar o log.
        </div>
      ) : linhas === null ? (
        <p className="pu2-carregando">Carregando…</p>
      ) : linhas.length === 0 ? (
        <div className="pu2-vazio">Nenhum acesso registrado.</div>
      ) : (
        <div className="pu2-tabela-moldura">
          <table className="pu2-tabela">
            <thead>
              <tr>
                <th>Quando</th>
                <th>Pessoa</th>
                <th>Perfil</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{quando.format(new Date(l.criado_em))}</td>
                  <td>
                    <strong>{l.nome}</strong>
                    <div className="pu2-ajuda">{l.email}</div>
                  </td>
                  <td>{PAPEL_LOG[l.papel] ?? l.papel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const pessoas = (criadoPor: string): [string, string][] => [
  ['Gerenciador Atende desenvolvido por', 'David de Souza Dichirico Pestilli'],
  ['Criado por', criadoPor],
  ['Agradecimento Especial a', 'Robson Alves Bezerra'],
];

export const CreditosPrazos: React.FC<{ onVoltar: () => void; criadoPor?: string }> = ({ onVoltar, criadoPor = 'Celso Luis de Araújo Guimarães Filho' }) => (
  <div>
    <TituloTela icone="creditos" onVoltar={onVoltar}>
      Créditos
    </TituloTela>
    <section className="pu2-secao">
      <h3 className="pu2-secao-rotulo">TJSP</h3>
      <div className="pu2-bloco">
        {pessoas(criadoPor).map(([titulo, nome]) => (
          <div key={titulo} className="pu2-creditos-grupo">
            <div className="pu2-dado-rotulo">{titulo}</div>
            <div className="pu2-dado-valor">{nome}</div>
          </div>
        ))}
      </div>
    </section>
    <section className="pu2-secao">
      <h3 className="pu2-secao-rotulo">Ícones e fonte</h3>
      <div className="pu2-bloco pu2-bloco-esquerda">
        <ul className="pu2-lista-simples pu2-creditos">
          {CREDITOS_ICONES.map((c) => (
            <li key={c.conjunto}>
              <strong>{c.conjunto}</strong>
              <span>{c.autorLicenca}</span>
            </li>
          ))}
          <li>
            <strong>Fonte Montserrat</strong>
            <span>Julieta Ulanovsky e colaboradores — SIL Open Font License</span>
          </li>
        </ul>
      </div>
    </section>
  </div>
);
