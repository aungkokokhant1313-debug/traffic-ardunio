/**
 * Lightweight, zero-dependency standard PKZIP (STORE) builder.
 * Uses chunked Blob parts so exporting 1,000+ 1280x960 JPEG images uses
 * minimal peak memory and completes in ~1 second.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  return { dosDate, dosTime };
}

const textEncoder = new TextEncoder();

export class ZipBuilder {
  constructor() {
    this.entries = [];
  }

  addText(path, text) {
    this.addBytes(path, textEncoder.encode(String(text)));
  }

  addBytes(path, uint8Data) {
    const cleanPath = String(path).replace(/^\/+/, '').replace(/\\/g, '/');
    const nameBytes = textEncoder.encode(cleanPath);
    const data = uint8Data instanceof Uint8Array ? uint8Data : new Uint8Array(uint8Data);
    this.entries.push({
      nameBytes,
      data,
      crc: crc32(data),
      size: data.byteLength
    });
  }

  getFileCount() {
    return this.entries.length;
  }

  clear() {
    this.entries = [];
  }

  buildBlob() {
    const { dosDate, dosTime } = getDosDateTime();
    const parts = [];
    const centralParts = [];
    let offset = 0;

    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      const nameLen = entry.nameBytes.length;

      // Local File Header (30 bytes + filename)
      const localHeader = new ArrayBuffer(30);
      const lv = new DataView(localHeader);
      lv.setUint32(0, 0x04034b50, true); // Local file header signature
      lv.setUint16(4, 20, true);         // Version needed (2.0)
      lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
      lv.setUint16(8, 0, true);          // Compression: 0 = STORE
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, entry.crc, true);
      lv.setUint32(18, entry.size, true);
      lv.setUint32(22, entry.size, true);
      lv.setUint16(26, nameLen, true);
      lv.setUint16(28, 0, true);         // Extra field length

      parts.push(new Uint8Array(localHeader), entry.nameBytes, entry.data);

      // Central Directory Header (46 bytes + filename)
      const cdHeader = new ArrayBuffer(46);
      const cv = new DataView(cdHeader);
      cv.setUint32(0, 0x02014b50, true); // Central directory signature
      cv.setUint16(4, 20, true);         // Version made by
      cv.setUint16(6, 20, true);         // Version needed
      cv.setUint16(8, 0x0800, true);     // UTF-8 filename flag
      cv.setUint16(10, 0, true);         // STORE
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, entry.crc, true);
      cv.setUint32(20, entry.size, true);
      cv.setUint32(24, entry.size, true);
      cv.setUint16(28, nameLen, true);
      cv.setUint16(30, 0, true);         // Extra length
      cv.setUint16(32, 0, true);         // Comment length
      cv.setUint16(34, 0, true);         // Disk number start
      cv.setUint16(36, 0, true);         // Internal attributes
      cv.setUint32(38, 0, true);         // External attributes
      cv.setUint32(42, offset, true);    // Relative offset of local header

      centralParts.push(new Uint8Array(cdHeader), entry.nameBytes);
      offset += 30 + nameLen + entry.size;
    }

    let cdSize = 0;
    for (let i = 0; i < centralParts.length; i++) {
      cdSize += centralParts[i].byteLength;
      parts.push(centralParts[i]);
    }

    // End of Central Directory Record (22 bytes)
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, this.entries.length, true);
    ev.setUint16(10, this.entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    parts.push(new Uint8Array(eocd));

    return new Blob(parts, { type: 'application/zip' });
  }
}
