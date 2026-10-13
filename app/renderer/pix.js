// Static Pix "copia e cola" (BR Code, EMV QR as the Banco Central's manual specifies), no amount: the
// person types the value in their bank (plan .specs/planos/apoio.md). Pure function, tested in
// test/pix-unit.mjs.
const field = (id, value) => `${id}${String(value.length).padStart(2, '0')}${value}`;
// Banks read only plain uppercase ASCII in name/city.
const plain = (s, max) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 .-]/g, '').trim().toUpperCase().slice(0, max);

// CRC16/CCITT-FALSE (poly 0x1021, init 0xFFFF), as 4 uppercase hex digits.
export function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function pixCode({ key, name, city, txid = '***' }) {
  const k = String(key || '').trim();
  if (!k) throw new Error('chave Pix vazia');
  const body = field('00', '01')
    + field('26', field('00', 'br.gov.bcb.pix') + field('01', k))
    + field('52', '0000') + field('53', '986') + field('58', 'BR')
    + field('59', plain(name, 25) || 'BANDO') + field('60', plain(city, 15) || 'BRASIL')
    + field('62', field('05', String(txid).slice(0, 25)))
    + '6304';
  return body + crc16(body);
}
