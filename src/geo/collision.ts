export function decodeCollision(buffer: ArrayBuffer) {
  if (buffer.byteLength < 16) throw new Error('Collision file is truncated');
  const header = new Uint32Array(buffer, 0, 4);
  if (header[0] !== 0x564c4433 || header[1] !== 1 || header[2] % 3 !== 0 || header[3] % 3 !== 0) throw new Error('Unsupported collision format');
  const expected = 16 + header[2] * 4 + header[3] * 4;
  if (buffer.byteLength !== expected) throw new Error('Collision length does not match header');
  const positions = new Float32Array(buffer, 16, header[2]);
  const indices = new Uint32Array(buffer, 16 + header[2] * 4, header[3]);
  return { positions, indices };
}
