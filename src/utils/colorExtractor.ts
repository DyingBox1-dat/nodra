function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/**
 * Extrae una paleta dominante de hasta 6 colores hexadecimales
 * analizando los píxeles de la imagen en un lienzo Canvas2D oculto.
 */
export function extractPaletteFromDataUrl(dataUrl: string, maxColors = 6): Promise<string[]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(['#1A1B20', '#8B5CF6', '#EDEDED']);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        const buckets = new Map<string, number>();

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 120) continue;
          // Cuantización en pasos de 16 para agrupar tonos cercanos
          const r = Math.round(data[i] / 16) * 16;
          const g = Math.round(data[i + 1] / 16) * 16;
          const b = Math.round(data[i + 2] / 16) * 16;
          const hex = rgbToHex(Math.min(255, r), Math.min(255, g), Math.min(255, b));
          buckets.set(hex, (buckets.get(hex) ?? 0) + 1);
        }

        const sorted = Array.from(buckets.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([hex]) => hex)
          .slice(0, maxColors);

        resolve(sorted.length > 0 ? sorted : ['#1A1B20', '#8B5CF6', '#EDEDED']);
      } catch {
        resolve(['#1A1B20', '#8B5CF6', '#EDEDED']);
      }
    };
    img.onerror = () => resolve(['#1A1B20', '#8B5CF6', '#EDEDED']);
    img.src = dataUrl;
  });
}
