/** Preferências: apelido, foto de perfil e tema (v3, Pacote 3). Para todos os perfis. */
import React, { useEffect, useRef, useState } from 'react';
import { LIMITE_APELIDO } from '../../services/preferenciasAppsService';
import { escalaDaFoto, gerarFoto, limitarPosicao, TAMANHO_MAXIMO_ARQUIVO, type Posicao } from './fotoPerfil';
import { Icone } from './Icone';

type Resposta = { sucesso: boolean; erro?: string };

interface Props {
  /** Primeiro nome do cadastro, usado quando não há apelido. */
  primeiroNome: string;
  apelido: string | null;
  foto: string | null;
  escuro: boolean;
  onApelido: (apelido: string | null) => Promise<Resposta>;
  onFoto: (foto: string | null) => Promise<Resposta>;
  onEscuro: (escuro: boolean) => void;
  onVoltar: () => void;
}

const SETAS: Record<string, [number, number]> = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] };

const AjustarFoto: React.FC<{ origem: string; onUsar: (foto: string) => Promise<void>; onCancelar: () => void }> = ({ origem, onUsar, onCancelar }) => {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState<Posicao>({ x: 0, y: 0 });
  const arraste = useRef<Posicao | null>(null);
  const cancelarRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => setFalhou(true);
    i.src = origem;
    return () => {
      i.onload = null;
      i.onerror = null;
    };
  }, [origem]);
  useEffect(() => cancelarRef.current?.focus(), []);

  const medida = { largura: img?.naturalWidth || 1, altura: img?.naturalHeight || 1 };
  const escala = escalaDaFoto(medida, zoom);
  const mover = (dx: number, dy: number) => setPos((p) => limitarPosicao({ x: p.x + dx, y: p.y + dy }, medida, escala));

  const usar = async () => {
    const foto = img && gerarFoto(img, escala, pos);
    if (!foto) return setFalhou(true);
    setSalvando(true);
    await onUsar(foto);
  };

  return (
    <div className="pu2-dialogo-fundo" onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation(); // o Esc fecha só o quadro, não o aplicativo
        if (!salvando) onCancelar();
      }}>
      <div className="pu2-dialogo pu2-foto-dialogo" role="dialog" aria-modal="true" aria-label="Ajustar a foto">
        <h3>Ajustar a foto</h3>
        {falhou ? (
          <div className="pu2-caixa pu2-caixa-erro" role="alert">
            Não foi possível abrir este arquivo. Use uma imagem JPG, PNG ou WebP.
          </div>
        ) : (
          <>
            <p className="pu2-ajuda">Arraste para posicionar e use a barra para aproximar.</p>
            <div
              className="pu2-foto-recorte"
              role="group"
              tabIndex={0}
              aria-label="Posição da foto: arraste ou use as setas do teclado"
              onKeyDown={(e) => {
                const passo = SETAS[e.key];
                if (!passo) return;
                e.preventDefault();
                mover(...passo);
              }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                arraste.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerMove={(e) => {
                if (!arraste.current) return;
                mover(e.clientX - arraste.current.x, e.clientY - arraste.current.y);
                arraste.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerUp={() => (arraste.current = null)}
              onPointerCancel={() => (arraste.current = null)}
            >
              {img && (
                <img
                  src={origem}
                  alt=""
                  draggable={false}
                  style={{
                    width: medida.largura * escala,
                    height: medida.altura * escala,
                    transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px))`,
                  }}
                />
              )}
              <span className="pu2-foto-mascara" />
            </div>
            <label className="pu2-foto-zoom">
              Aproximar
              <input
                type="range"
                min={1}
                max={3}
                step={0.02}
                value={zoom}
                onChange={(e) => {
                  const novo = Number(e.target.value);
                  setZoom(novo);
                  setPos((p) => limitarPosicao(p, medida, escalaDaFoto(medida, novo)));
                }}
              />
            </label>
          </>
        )}
        <div className="pu2-acoes">
          <button ref={cancelarRef} type="button" className="pu2-botao pu2-botao-secundario" onClick={onCancelar} disabled={salvando}>
            {falhou ? 'Fechar' : 'Cancelar'}
          </button>
          {!falhou && (
            <button type="button" className="pu2-botao pu2-botao-primario" onClick={() => void usar()} disabled={!img || salvando}>
              {salvando ? 'Salvando…' : 'Usar esta foto'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

const MiniaturaTema: React.FC<{ escura: boolean }> = ({ escura }) => (
  <span className={`pu2-tema-mini${escura ? ' escura' : ''}`} aria-hidden="true">
    <i className="topo" />
    <i className="lado" />
    <i className="cartao um" />
    <i className="cartao dois" />
    <i className="botao" />
  </span>
);

export const PreferenciasV2: React.FC<Props> = ({ primeiroNome, apelido, foto, escuro, onApelido, onFoto, onEscuro, onVoltar }) => {
  const [texto, setTexto] = useState(apelido ?? '');
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [origem, setOrigem] = useState<string | null>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);

  // O apelido pode chegar do servidor depois que a tela abriu.
  useEffect(() => setTexto(apelido ?? ''), [apelido]);
  // Libera a memória da imagem escolhida.
  useEffect(() => () => void (origem && URL.revokeObjectURL(origem)), [origem]);

  const limpo = texto.trim().replace(/\s+/g, ' ');
  const mudou = limpo !== (apelido ?? '');

  const avisar = (r: Resposta, sucesso: string) => setAviso(r.sucesso ? { erro: false, texto: sucesso } : { erro: true, texto: r.erro ?? 'Não foi possível salvar.' });

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mudou || salvando) return;
    setSalvando(true);
    const r = await onApelido(limpo || null);
    setSalvando(false);
    avisar(r, limpo ? `Agora o aplicativo chama você de ${limpo}.` : 'Apelido removido. O aplicativo volta a usar o seu nome do cadastro.');
  };

  const escolher = (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    e.target.value = ''; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    setAviso(null);
    if (arquivo.size > TAMANHO_MAXIMO_ARQUIVO) {
      setAviso({ erro: true, texto: 'A imagem é grande demais. Use um arquivo de até 20 MB.' });
      return;
    }
    setOrigem(URL.createObjectURL(arquivo));
  };

  const remover = async () => {
    setSalvando(true);
    const r = await onFoto(null);
    setSalvando(false);
    avisar(r, 'Foto removida.');
  };

  return (
    <div className="pu2-preferencias">
      <div className="pu2-titulo-tela">
        <h2>
          <Icone nome="preferencias" tamanho="1em" />
          Preferências
        </h2>
        <button type="button" className="pu2-botao pu2-botao-link" onClick={onVoltar}>
          <Icone nome="voltar" tamanho={14} />
          Voltar
        </button>
      </div>
      <p className="pu2-subtitulo">
        Só você vê o seu apelido e a sua foto. Nas anotações, no histórico e nas Estatísticas continua o seu nome completo.
      </p>

      {aviso && (
        <div className={`pu2-caixa ${aviso.erro ? 'pu2-caixa-erro' : 'pu2-caixa-sucesso'} pu2-retorno`} role={aviso.erro ? 'alert' : 'status'}>
          <span>
            {!aviso.erro && <strong>Pronto! </strong>}
            {aviso.texto}
          </span>
          <button type="button" onClick={() => setAviso(null)} aria-label="Fechar aviso">
            ×
          </button>
        </div>
      )}

      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo">Como quer ser chamado(a)</h3>
        <div className="pu2-bloco">
          <form onSubmit={(e) => void salvar(e)}>
            <label className="pu2-rotulo" htmlFor="pu2-apelido">
              Apelido
            </label>
            <div className="pu2-linha-apelido">
              <input
                id="pu2-apelido"
                className="pu2-entrada"
                autoComplete="off"
                maxLength={LIMITE_APELIDO}
                placeholder={primeiroNome}
                value={texto}
                onChange={(e) => {
                  setTexto(e.target.value);
                  setAviso(null);
                }}
              />
              <button type="submit" className="pu2-botao pu2-botao-primario" disabled={!mudou || salvando}>
                Salvar
              </button>
            </div>
            <p className="pu2-ajuda">
              Até {LIMITE_APELIDO} letras. O aplicativo vai cumprimentar você assim: <strong>Olá, {limpo || primeiroNome}!</strong> Em branco, usa o
              seu primeiro nome.
            </p>
          </form>
        </div>
      </section>

      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo">Foto de perfil</h3>
        <div className="pu2-bloco">
          <div className="pu2-foto-linha">
            <span className="pu2-foto-grande">{foto ? <img src={foto} alt="Sua foto atual" /> : <Icone nome="pessoa" tamanho={58} />}</span>
            <div className="pu2-foto-acoes">
              <div className="pu2-foto-botoes">
                <button type="button" className="pu2-botao pu2-botao-primario" onClick={() => arquivoRef.current?.click()} disabled={salvando}>
                  {foto ? 'Trocar foto' : 'Escolher foto'}
                </button>
                {foto && (
                  <button type="button" className="pu2-botao pu2-botao-secundario" onClick={() => void remover()} disabled={salvando}>
                    Remover
                  </button>
                )}
              </div>
              <p className="pu2-ajuda">
                Aparece no alto do painel lateral, no lugar do balão. JPG, PNG ou WebP. A imagem é reduzida no seu aparelho antes do envio, então o
                arquivo original não é guardado.
              </p>
            </div>
            <input ref={arquivoRef} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Arquivo da foto" onChange={escolher} />
          </div>
        </div>
      </section>

      <section className="pu2-secao">
        <h3 className="pu2-secao-rotulo" id="pu2-tema">
          Tema
        </h3>
        <div className="pu2-bloco">
          <div className="pu2-temas" role="radiogroup" aria-labelledby="pu2-tema">
            {[false, true].map((opcao) => (
              <label key={String(opcao)} className={`pu2-tema${escuro === opcao ? ' marcado' : ''}`}>
                <input type="radio" name="pu2-tema" checked={escuro === opcao} onChange={() => onEscuro(opcao)} />
                <MiniaturaTema escura={opcao} />
                <span>{opcao ? 'Escuro' : 'Claro'}</span>
              </label>
            ))}
          </div>
          <p className="pu2-ajuda">Muda na hora e vale também para o Gerenciador Atende. A impressão e os PDFs saem sempre no tema claro.</p>
        </div>
      </section>

      {origem && (
        <AjustarFoto
          key={origem}
          origem={origem}
          onCancelar={() => setOrigem(null)}
          onUsar={async (nova) => {
            const r = await onFoto(nova);
            setOrigem(null);
            avisar(r, 'Foto atualizada.');
          }}
        />
      )}
    </div>
  );
};
