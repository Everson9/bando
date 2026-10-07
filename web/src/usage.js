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
