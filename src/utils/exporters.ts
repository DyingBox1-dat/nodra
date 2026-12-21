import { brushPath } from './brush';
import type { CanvasNode } from '../types/editor';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderNodeToSvg(node: CanvasNode, offsetX = 0, offsetY = 0, annotated = true): string {
  if (!annotated && (node.type === 'annotation' || (node.type === 'brush' && !node.inDesign)))
    return '';
  if (!node.visible) return '';
  const x = node.x + offsetX;
  const y = node.y + offsetY;
  const w = node.width;
  const h = node.height;
  // En SVG el borde se centra en la ruta. Igualar la posición del inspector.
  const inset =
    Math.min(w / 2, h / 2, node.strokeWidth / 2) *
    (node.strokePosition === 'inside' ? 1 : node.strokePosition === 'outside' ? -1 : 0);
  const r = node.borderRadius.tl;
  const gradient = 'gradient-' + encodeURIComponent(node.id);
  const fill =
    node.fillType === 'gradient'
      ? 'url(#' + gradient + ')'
      : node.fill === 'transparent'
        ? 'none'
        : escapeXml(node.fill);
  const fillAlpha = node.fillAlpha / 100;
  const stroke = node.strokeWidth > 0 ? escapeXml(node.strokeColor) : 'none';
  const opacity = (node.opacity / 100).toFixed(2);
  const transform =
    node.rotation !== 0 ? ` transform="rotate(${node.rotation} ${x + w / 2} ${y + h / 2})"` : '';

  const parts: string[] = [];
  if (node.fillType === 'gradient')
    parts.push(
      `<defs><linearGradient id="${gradient}" gradientTransform="rotate(${(node.gradientAngle ?? 135) - 90} .5 .5)"><stop stop-color="${escapeXml(node.fill)}"/><stop offset="100%" stop-color="${escapeXml(node.gradientEndColor ?? '#4C1D95')}"/></linearGradient></defs>`
    );

  if (node.type === 'ellipse') {
    parts.push(
      `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2 - inset}" ry="${h / 2 - inset}" fill="${fill}" stroke="${stroke}" stroke-width="${node.strokeWidth}" fill-opacity="${fillAlpha}" />`
    );
  } else if (node.type === 'brush' && node.points && node.brushShape) {
    const d = brushPath(node.points, node.strokeWidth, node.brushShape, node.brushSpacing ?? 1);
    parts.push(`<path d="${d}" transform="translate(${x} ${y})" fill="${stroke}"/>`);
  } else if (
    (node.type === 'vector' || node.type === 'brush') &&
    node.points &&
    node.points.length > 1
  ) {
    const d = node.points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${Math.round(x + p.x)} ${Math.round(y + p.y)}`)
      .join(' ');
    parts.push(
      `<path d="${d}" fill="${node.type === 'vector' ? fill : 'none'}" stroke="${stroke}" stroke-width="${node.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" fill-opacity="${fillAlpha}" />`
    );
  } else if (node.type === 'image' && node.content?.imageUrl) {
    parts.push(
      `<image href="${escapeXml(node.content.imageUrl)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" />`
    );
  } else if (Object.values(node.borderRadius).some((value) => value !== r)) {
    const x0 = x + inset,
      y0 = y + inset,
      x1 = x + w - inset,
      y1 = y + h - inset;
    const corner = (v: number) => Math.max(0, Math.min(v, w / 2, h / 2) - inset);
    const tl = corner(r),
      tr = corner(node.borderRadius.tr),
      br = corner(node.borderRadius.br),
      bl = corner(node.borderRadius.bl);
    const d = `M${x0 + tl} ${y0} H${x1 - tr} A${tr} ${tr} 0 0 1 ${x1} ${y0 + tr} V${y1 - br} A${br} ${br} 0 0 1 ${x1 - br} ${y1} H${x0 + bl} A${bl} ${bl} 0 0 1 ${x0} ${y1 - bl} V${y0 + tl} A${tl} ${tl} 0 0 1 ${x0 + tl} ${y0} Z`;
    parts.push(
      `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${node.strokeWidth}" fill-opacity="${fillAlpha}" />`
    );
  } else {
    parts.push(
      `<rect x="${x + inset}" y="${y + inset}" width="${w - 2 * inset}" height="${h - 2 * inset}" rx="${Math.max(0, r - inset)}" fill="${fill}" stroke="${stroke}" stroke-width="${node.strokeWidth}" fill-opacity="${fillAlpha}" />`
    );
  }

  if (
    node.content?.title &&
    !node.content.inkUrl &&
    node.type !== 'image' &&
    !node.children?.length &&
    !['select', 'input', 'textarea'].includes(node.type)
  ) {
    const tx = node.type === 'button' ? x + w / 2 : x + node.padding.left;
    const ty =
      node.type === 'button' ? y + h / 2 + 4 : y + node.padding.top + node.typography.fontSize;
    const anchor = node.type === 'button' ? 'middle' : 'start';
    parts.push(
      `<text x="${tx}" y="${ty}" text-anchor="${anchor}" fill="${node.content.textColor ?? '#EDEDED'}" font-family="sans-serif" font-size="${node.typography.fontSize}" font-weight="${escapeXml(node.typography.fontWeight)}">${escapeXml(node.content.title)}</text>`
    );
  }

  if (node.content?.label) {
    parts.push(
      `<text x="${x + node.padding.left}" y="${y + node.padding.top + 10}" fill="#8E8E93" font-family="sans-serif" font-size="10">${escapeXml(node.content.label.toUpperCase())}</text>`
    );
  }

  if (
    node.content?.value &&
    !node.content.inkUrl &&
    ['select', 'input', 'textarea'].includes(node.type)
  ) {
    parts.push(
      `<text x="${x + node.padding.left}" y="${y + node.padding.top + 28}" fill="${node.content.textColor ?? '#EDEDED'}" font-family="sans-serif" font-size="${node.typography.fontSize}">${escapeXml(node.content.value.slice(0, 68))}</text>`
    );
  }

  if (node.type === 'tags' && node.content?.tags)
    parts.push(
      `<text x="${x + node.padding.left}" y="${y + h / 2 + 4}" fill="${escapeXml(node.content.textColor ?? '#EDEDED')}" font-size="${node.typography.fontSize}">${escapeXml(node.content.tags.join('  '))}</text>`
    );
  if (node.content?.inkUrl)
    parts.push(
      `<image href="${escapeXml(node.content.inkUrl)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" />`
    );
  if (node.children) {
    for (const child of node.children) {
      parts.push(renderNodeToSvg(child, x, y, annotated));
    }
  }

  if (node.type === 'annotation' && node.content?.note)
    parts.push(
      `<text x="${x + 10}" y="${y + 38}" fill="#EDEDED" font-size="12">${escapeXml(node.content.note)}</text>`
    );
  if (node.cutMask) {
    const mask = 'cut-' + encodeURIComponent(node.id);
    const body = parts.join('');
    parts.length = 0;
    parts.push(
      `<defs><mask id="${mask}" maskUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${h}"><image href="${escapeXml(node.cutMask)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none"/></mask></defs><g mask="url(#${mask})">${body}</g>`
    );
  }
  return `<g opacity="${opacity}"${transform}>${parts.join('\n  ')}</g>`;
}

export function buildProjectSvg(
  nodes: CanvasNode[],
  width = 960,
  height = 760,
  bgColor = '#17181C',
  annotated = true
): string {
  const body = nodes.map((n) => renderNodeToSvg(n, 0, 0, annotated)).join('\n  ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="${bgColor}" />
  ${body}
</svg>`;
}

export function exportSvgToPngDataUrl(
  svgString: string,
  width: number,
  height: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('No se pudo inicializar Canvas 2D'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

export function downloadBlobUrl(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
}

export function downloadTextFile(
  content: string,
  filename: string,
  mime = 'text/plain;charset=utf-8'
) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  downloadBlobUrl(url, filename);
  URL.revokeObjectURL(url);
}
