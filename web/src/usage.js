// What the Cloudflare account has used against the free plan, read from the GraphQL analytics API
// (same numbers as the dashboard). Shared by the Worker (hourly cron, CF_API_TOKEN secret) and
// scripts/painel.js (owner's PC, wrangler login). Billing is per account, so R2 counts every
// bucket and Realtime counts TURN + SFU together.

// Free-plan allowances (checked 2026-10-07; conferir em dash.cloudflare.com → Billing se mudar).
export const LIMITS = {
  realtimeGB: { label: 'Live e TURN (tráfego que sai)', max: 1000, unit: 'GB', per: 'mês' },
  workersReq: { label: 'Requisições do site/API', max: 100_000, unit: '', per: 'dia' },
  doReq: { label: 'Requisições do servidor (Durable Object)', max: 100_000, unit: '', per: 'dia' },
  doRowsRead: { label: 'Linhas lidas do banco', max: 5_000_000, unit: '', per: 'dia' },
  doRowsWritten: { label: 'Linhas gravadas no banco', max: 100_000, unit: '', per: 'dia' },
  doSqlGB: { label: 'Tamanho do banco', max: 5, unit: 'GB', per: 'total' },
  r2GB: { label: 'Arquivos guardados (R2, todos os baldes)', max: 10, unit: 'GB', per: 'total' },
  r2ClassA: { label: 'R2 gravações (classe A)', max: 1_000_000, unit: '', per: 'mês' },
  r2ClassB: { label: 'R2 leituras (classe B)', max: 10_000_000, unit: '', per: 'mês' },
};

const GB = 1e9;
// R2 operation classes as Cloudflare bills them; deletes and aborts are free.
const isClassA = (t) => /^(Put|Copy|List|CreateMultipart|UploadPart|CompleteMultipart|PutBucket|DeleteBucket|CreateBucket)/.test(t);
const isClassB = (t) => /^(Get|Head)/.test(t);

export async function cloudUsage(token, account, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const recent = new Date(now.getTime() - 3 * 3600_000).toISOString();
  const query = `{ viewer { accounts(filter: { accountTag: "${account}" }) {
    turn: callsTurnUsageAdaptiveGroups(limit: 1, filter: { datetimeHour_geq: "${monthStart}" }) { sum { egressBytes } }
    sfu: callsUsageAdaptiveGroups(limit: 1, filter: { datetimeHour_geq: "${monthStart}" }) { sum { egressBytes } }
    workers: workersInvocationsAdaptive(limit: 1, filter: { date_geq: "${day}" }) { sum { requests errors } }
    doReq: durableObjectsInvocationsAdaptiveGroups(limit: 1, filter: { date_geq: "${day}" }) { sum { requests } }
    doPer: durableObjectsPeriodicGroups(limit: 1, filter: { date_geq: "${day}" }) { sum { rowsRead rowsWritten } }
    doSql: durableObjectsSqlStorageGroups(limit: 1, filter: { date_geq: "${day}" }) { max { storedBytes } }
    r2store: r2StorageAdaptiveGroups(limit: 100, filter: { datetime_geq: "${recent}" }, orderBy: [datetime_DESC]) { max { payloadSize metadataSize objectCount } dimensions { bucketName datetime } }
    r2ops: r2OperationsAdaptiveGroups(limit: 100, filter: { datetime_geq: "${monthStart}" }) { sum { requests } dimensions { actionType } }
  } } }`;
  const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const j = await r.json();
  if (j.errors?.length || !j.data) throw new Error('Cloudflare: ' + (j.errors?.[0]?.message || r.status));
  const a = j.data.viewer.accounts[0] || {};
  const first = (x) => (x && x[0]) || {};
  // Newest reading per bucket (rows come newest first).
  const buckets = {};
  for (const g of a.r2store || []) if (!buckets[g.dimensions.bucketName]) buckets[g.dimensions.bucketName] = { bytes: (g.max.payloadSize || 0) + (g.max.metadataSize || 0), objects: g.max.objectCount || 0 };
  let classA = 0, classB = 0;
  for (const g of a.r2ops || []) { const t = g.dimensions.actionType; if (isClassA(t)) classA += g.sum.requests; else if (isClassB(t)) classB += g.sum.requests; }
  const turn = first(a.turn).sum?.egressBytes || 0, sfu = first(a.sfu).sum?.egressBytes || 0;
  return {
    at: now.toISOString(),
    values: {
      realtimeGB: (turn + sfu) / GB,
      workersReq: first(a.workers).sum?.requests || 0,
      doReq: first(a.doReq).sum?.requests || 0,
      doRowsRead: first(a.doPer).sum?.rowsRead || 0,
      doRowsWritten: first(a.doPer).sum?.rowsWritten || 0,
      doSqlGB: (first(a.doSql).max?.storedBytes || 0) / GB,
      r2GB: Object.values(buckets).reduce((s, b) => s + b.bytes, 0) / GB,
      r2ClassA: classA,
      r2ClassB: classB,
    },
    detail: { turnGB: turn / GB, sfuGB: sfu / GB, workerErrors: first(a.workers).sum?.errors || 0, buckets },
  };
}

// ---------- usage brake for Cloudflare Realtime (SFU + TURN egress) ----------
// Owner's rule (.specs/planos/sfu-3mais.md, decision 4): never go past the free 1 TB a month.
//   < 80%  'on'      calls of 3+ go through the SFU as usual
//   80-95% 'capped'  the live through the SFU is capped (720p30 at a lighter bitrate, ladder top 720p30)
//   >= 95% 'off'     no SFU for anyone (sfuAllowed false): every call quietly goes P2P
// The month is the UTC calendar month, the same one Cloudflare bills by: the level resets at 00:00 UTC
// on the 1st (21:00 the day before in Brasília).
// Two sources, the higher one wins:
//   reading  'usage:last' (hourly cron with CF_API_TOKEN, scripts/painel.js, or admin usage:put). Only a
//            reading taken in the current month counts; one from an earlier month is the month reset.
//            A reading older than 26 h (stale) still counts: usage only grows inside a month, so it is a
//            floor and the level it gave is kept. What clients reported after it is added on top.
//   estimate 'usage:est', what apps from 0.2.26 on report receiving from Cloudflare (SFU pulls plus
//            P2P links that go through the TURN relay), summed per month. Older apps report nothing,
//            so it undercounts; it is a backstop for when there is no token, not the bill.
// No reading this month at all: the estimate alone decides (starts 'on', caps once it passes 80%).
// Trusted reading: one less than 2 h old (trustMs) and above 0 GB. Then the estimate only adds what
// clients counted AFTER it (bounded by the server-wide rate, EST.dayBytes), not its whole-month total:
// a lying client can't inflate past a fresh Cloudflare number. A reading of exactly 0 is never trusted
// (a broken token must not silently switch the brake off); then the higher of the two wins, as before.
// Month memory (prev = the stored brake:level, { month, maxPct }): usage only grows inside a month, so
// the decision uses the highest percentage seen this month. An hourly reading that lands lower
// (Cloudflare's analytics lag, the since-reading count restarting at each reading) can neither lift
// 'off' nor turn TURN back on. Only the owner lowers it (admin brake:reset, or usage:put/usage:est with
// reset), e.g. after a wrong estimate.
// relayOff (>= 98%): /api/turn stops handing out TURN credentials too. TURN egress is billed in the
// same 1 TB, and after 'off' it is the only thing still growing. From 'off' on, credentials are handed
// out for 2 h instead of 24 h (offTurnTtlS), so after the cut no client relays for long (see turn() in
// worker.js for the 0.2.24 apps). Calls between two homes behind CGNAT may then fail to connect until
// the month turns: the owner's rule is that the free tier is never passed.
export const BRAKE = { capPct: 80, offPct: 95, relayOffPct: 98, staleMs: 26 * 3600_000, trustMs: 2 * 3600_000, turnTtlS: 86400, offTurnTtlS: 7200 };
export const monthOf = (t) => new Date(t).toISOString().slice(0, 7);

// What one 'sfu:usage' count may add to the monthly estimate. take: what the server accepts from the
// app's pending bytes now (the rest above the per-count ceiling stays pending in the app). counted:
// what really goes into the estimate, after a per-account daily ceiling (40 GB: ~13 h of a heavy
// 5-person SFU call) and a server-wide daily ceiling (150 GB: ~6x the expected average day). So one
// modified client needs 24+ days to push a token-less month to 98%, and with a token it can only add
// to the hour since the last reading. Above a daily ceiling the bytes are dropped, not kept pending.
export const EST = { perCount: 1_500_000_000, accountDay: 40e9, dayBytes: 150e9 };
export function estAdd({ b, accountToday = 0, totalToday = 0 }) {
  const take = Math.min(Math.max(0, Math.floor(+b) || 0), EST.perCount);
  const counted = Math.max(0, Math.min(take, EST.accountDay - accountToday, EST.dayBytes - totalToday));
  return { take, counted };
}

export function brakeOf({ reading, estimate, prev = null, now = Date.now(), maxGB = LIMITS.realtimeGB.max }) {
  const month = monthOf(now);
  const at = reading?.at ? new Date(reading.at).getTime() : NaN;
  const inMonth = Number.isFinite(at) && monthOf(at) === month && Number.isFinite(+reading?.values?.realtimeGB);
  const readingGB = inMonth ? Math.max(0, +reading.values.realtimeGB) : null;
  const est = estimate && estimate.month === month ? estimate : null;
  const estimateGB = est ? Math.max(0, +est.bytes || 0) / GB : 0;
  // Client bytes counted after the reading was stored (estAtReading = the estimate at that moment).
  let sinceGB = readingGB != null && est ? Math.max(0, ((+est.bytes || 0) - (est.month === reading.estMonth ? +reading.estAtReading || 0 : 0)) / GB) : 0;
  const fresh = readingGB != null && +now - at < BRAKE.trustMs;
  const trusted = fresh && readingGB > 0;
  // Bounded: never more than the server-wide daily ceiling allows for the hours since the reading.
  if (trusted) sinceGB = Math.min(sinceGB, ((Math.max(0, +now - at) / 3600_000 + 1) * EST.dayBytes) / 24 / GB);
  const fromReading = readingGB != null ? readingGB + sinceGB : 0;
  const nowGB = trusted ? fromReading : Math.max(fromReading, estimateGB);
  const rawPct = (nowGB / maxGB) * 100;
  const memPct = prev && prev.month === month && Number.isFinite(+prev.maxPct) ? Math.max(0, +prev.maxPct) : 0;
  const pct = Math.max(rawPct, memPct);
  const gb = (pct / 100) * maxGB;
  const source = memPct > rawPct ? 'memory'
    : readingGB == null ? (estimateGB > 0 ? 'estimate' : 'none')
    : !trusted && estimateGB > fromReading ? 'estimate' : sinceGB > 0 ? 'reading+estimate' : 'reading';
  const level = pct >= BRAKE.offPct ? 'off' : pct >= BRAKE.capPct ? 'capped' : 'on';
  return {
    level, relayOff: pct >= BRAKE.relayOffPct, pct, rawPct, gb, maxGB, source, month, trusted,
    readingGB, readingAt: Number.isFinite(at) ? new Date(at).toISOString() : null,
    stale: !inMonth || +now - at > BRAKE.staleMs, estimateGB,
  };
}
