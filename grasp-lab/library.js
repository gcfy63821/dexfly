export const defaults = [null, 'Block', null]
export const originals = {
  Ball: { color: '#709789', size: [0.072, 0.072, 0.072], height: 0.036 },
  Can: { color: '#fa671e', size: [0.064, 0.064, 0.14], height: 0.07 },
  Block: { color: '#54678d', size: [0.05, 0.05, 0.05], height: 0.025 },
}
export async function unpack(file) {
  const res = await fetch('./data/' + file)
  if (!res.ok) throw Error('Missing ' + file)
  const data = await res.arrayBuffer()
  if (new Uint8Array(data)[0] !== 31) return data
  return new Response(
    new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer()
}
