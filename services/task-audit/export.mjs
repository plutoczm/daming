import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';

// Keep private payloads, command JSON, titles, paths and goals inside SQLite.
export function batch(db, cursor, limit=200) {
  const after=cursor.position;
  db.exec('BEGIN');
  try {
    const head=db.prepare('SELECT coalesce(max(sequence),0) AS n FROM daming_events').get().n;
    if (after) {
      const anchor=db.prepare('SELECT source_id,event_id FROM daming_events WHERE sequence=?').get(after);
      if (!anchor || anchor.source_id!==cursor.source_id || anchor.event_id!==cursor.event_id) {
        throw Error('checkpoint does not match local event log');
      }
    }
    const events=db.prepare(`
      SELECT sequence AS seq,source_id,event_id,task_id,
        json_extract(data,'$.runId') AS run_id,
        json_extract(data,'$.attemptId') AS attempt_id,
        json_extract(data,'$.type') AS event_type,
        json_extract(data,'$.snapshot.status') AS status,
        json_extract(data,'$.occurredAt') AS occurred_at
      FROM daming_events WHERE sequence>? ORDER BY sequence LIMIT ?
    `).all(after,limit);
    if (events.some((e,i)=>e.seq!==after+i+1)) throw Error('gap in event log');
    return {after,head,events};
  } finally {
    db.exec('ROLLBACK');
  }
}

async function main() {
  const [, , file, mode]=process.argv;
  const token=process.env.AUDIT_WRITE_TOKEN;
  const port=Number(process.env.AUDIT_PORT ?? 18731);
  if (!file || !token || !Number.isInteger(port) || port<1 || port>65535 ||
      (mode && mode!=='--follow')) throw Error('usage: node export.mjs FILE [--follow], set AUDIT_WRITE_TOKEN');
  const db=new DatabaseSync(file,{readOnly:true,timeout:2000,allowExtension:false});
  db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF');
  async function request(path, data) {
    const res=await fetch('http://127.0.0.1:'+port+'/v1/'+path,{
      method:data?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:data?JSON.stringify(data):undefined
    });
    if (!res.ok) throw Error('audit HTTP '+res.status);
    return res.json();
  }
  let wait=1000;
  try {
    for (;;) {
      try {
        const cursor=await request('cursor');
        const page=batch(db,cursor);
        const result=await request('events',page);
        console.log(JSON.stringify({position:result.position,head:page.head}));
        wait=1000;
        if (result.position<page.head) continue;
        if (!mode) break;
        await delay(5000);
      } catch (e) {
        if (!mode || /checkpoint|gap|HTTP 4/.test(e.message)) throw e;
        console.error('audit sync unavailable, retrying in '+wait+' ms');
        await delay(wait);
        wait=Math.min(30000,wait*2);
      }
    }
  } finally { db.close(); }
}

if (import.meta.main) await main();
