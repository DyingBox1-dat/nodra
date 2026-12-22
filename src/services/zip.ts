/** Un archivo ZIP sin comprimir: junta varios archivos en una sola descarga. */
export interface ZipEntry {
  name: string;
  content: string | Uint8Array | Blob;
}

const TABLE = Uint32Array.from({ length: 256 }, (_, i) => {
  let value = i;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});
function crc32(data: Uint8Array) {
  let value = 0xffffffff;
  for (const byte of data) value = (value >>> 8) ^ TABLE[(value ^ byte) & 255];
  return (value ^ 0xffffffff) >>> 0;
}
async function bytesOf(content: ZipEntry['content']) {
  if (typeof content === 'string') return new TextEncoder().encode(content);
  return content instanceof Blob ? new Uint8Array(await content.arrayBuffer()) : content;
}

export async function zip(entries: ZipEntry[], date = new Date()): Promise<Blob> {
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  let offset = 0;
  /** Campos de 2 o 4 bytes, uno detrás de otro, como los pide el formato. */
  const pack = (...fields: [2 | 4, number][]) => {
    const data = new Uint8Array(fields.reduce((sum, [size]) => sum + size, 0));
    const view = new DataView(data.buffer);
    let at = 0;
    for (const [size, value] of fields) {
      if (size === 2) view.setUint16(at, value, true);
      else view.setUint32(at, value, true);
      at += size;
    }
    return data;
  };
  for (const { name, content } of entries) {
    const data = await bytesOf(content);
    const path = new TextEncoder().encode(name);
    // El bit 11 indica que los nombres van en UTF-8, para las tildes.
    const common: [2 | 4, number][] = [
      [2, 20],
      [2, 0x800],
      [2, 0],
      [2, time],
      [2, day],
      [4, crc32(data)],
      [4, data.length],
      [4, data.length],
      [2, path.length],
      [2, 0],
    ];
    const header = pack([4, 0x04034b50], ...common);
    parts.push(header, path, data);
    index.push(
      pack([4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]),
      path
    );
    offset += header.length + path.length + data.length;
  }
  const size = index.reduce((sum, part) => sum + part.length, 0);
  const end = pack(
    [4, 0x06054b50],
    [2, 0],
    [2, 0],
    [2, entries.length],
    [2, entries.length],
    [4, size],
    [4, offset],
    [2, 0]
  );
  return new Blob([...parts, ...index, end] as BlobPart[], { type: 'application/zip' });
}

/** Contenido de una dirección `data:`, con texto o en base 64. */
export async function dataBlob(url: string) {
  return (await fetch(url)).blob();
}
