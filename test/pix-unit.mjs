// Static Pix code (app/renderer/pix.js): CRC16 against the standard check value, layout of the EMV
// fields, accents stripped, and a QR made from it with the vendored generator.
// Run: node test/pix-unit.mjs
import { crc16, pixCode } from '../app/renderer/pix.js';
import qrcode from '../app/renderer/vendor/qrcode.js';

let fails = 0;
const ok = (c, m, x = '') => { console.log((c ? 'OK   ' : 'FALHA ') + m + (x ? '  ' + x : '')); if (!c) fails++; };

ok(crc16('123456789') === '29B1', 'CRC16/CCITT-FALSE: valor de referência "123456789" = 29B1', crc16('123456789'));
const key = '123e4567-e89b-12d3-a456-426614174000';
const code = pixCode({ key, name: 'João Conceição', city: 'São Paulo' });
console.log('INFO', code);
ok(code.startsWith('000201'), 'começa com o formato 01');
ok(code.includes('0014br.gov.bcb.pix0136' + key), 'conta Pix com a chave aleatória');
ok(code.includes('5204000053039865802BR'), 'categoria, moeda (986) e país');
ok(code.includes('5914JOAO CONCEICAO') && code.includes('6009SAO PAULO'), 'nome e cidade sem acento, em maiúsculas');
ok(code.includes('62070503***'), 'identificador *** (sem cobrança específica)');
ok(/6304[0-9A-F]{4}$/.test(code) && crc16(code.slice(0, -4)) === code.slice(-4), 'CRC no fim confere');
ok(!/5404/.test(code), 'sem valor fixo (a pessoa escolhe no banco)');
let threw = false; try { pixCode({ key: ' ' }); } catch { threw = true; }
ok(threw, 'chave vazia recusada');
const qr = qrcode(0, 'M'); qr.addData(code); qr.make();
ok(qr.getModuleCount() >= 33, 'QR gerado a partir do código', `${qr.getModuleCount()} módulos`);
console.log(fails ? `\n${fails} FALHA(S)` : '\ntudo OK');
process.exit(fails ? 1 : 0);
