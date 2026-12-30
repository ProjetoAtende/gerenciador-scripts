/** Contas do enquadramento da foto de perfil (sem tela, para poderem ser testadas). */

/** Lado do quadro de recorte na tela, em pixels. */
export const LADO_RECORTE = 260;
/** Lado da foto gravada. */
export const LADO_FOTO = 256;
export const TAMANHO_MAXIMO_ARQUIVO = 20 * 1024 * 1024;

export interface Medida {
  largura: number;
  altura: number;
}
export interface Posicao {
  x: number;
  y: number;
}

/** Escala em que a imagem cobre o quadro inteiro, vezes a aproximação escolhida. */
export function escalaDaFoto(img: Medida, zoom: number): number {
  return Math.max(LADO_RECORTE / img.largura, LADO_RECORTE / img.altura) * zoom;
}

/** Impede que a imagem saia do quadro e deixe uma faixa vazia. */
export function limitarPosicao(p: Posicao, img: Medida, escala: number): Posicao {
  const mx = Math.max(0, (img.largura * escala - LADO_RECORTE) / 2);
  const my = Math.max(0, (img.altura * escala - LADO_RECORTE) / 2);
  return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) };
}

/** Recorta e reduz: o arquivo original não sai do aparelho. */
export function gerarFoto(img: HTMLImageElement, escala: number, pos: Posicao): string | null {
  const tela = document.createElement('canvas');
  tela.width = LADO_FOTO;
  tela.height = LADO_FOTO;
  const ctx = tela.getContext('2d');
  if (!ctx) return null;
  const k = LADO_FOTO / LADO_RECORTE;
  const l = img.naturalWidth * escala;
  const a = img.naturalHeight * escala;
  // Fundo branco para PNG e WebP transparentes (o JPEG não tem transparência).
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, LADO_FOTO, LADO_FOTO);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, ((LADO_RECORTE - l) / 2 + pos.x) * k, ((LADO_RECORTE - a) / 2 + pos.y) * k, l * k, a * k);
  return tela.toDataURL('image/jpeg', 0.85);
}
