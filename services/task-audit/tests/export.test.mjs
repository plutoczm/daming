import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { batch } from '../export.mjs';

test('export extracts only allowed fields and rejects a different log', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE daming_events(sequence INTEGER PRIMARY KEY,source_id,event_id,task_id,data)');
  const add = db.prepare('INSERT INTO daming_events VALUES(?,?,?,?,?)');
  for (let seq=1; seq<=3; seq++) {
    add.run(seq,'host','id'+seq,'task',JSON.stringify({
      type:'task_created', runId:'r', attemptId:'a', occurredAt:'2026-01-01T00:00:00Z',
      commandJson:'secret', details:{private:'secret'}, snapshot:{status:'draft',goal:'secret'}
    }));
  }
  const first=batch(db,{position:0},2);
  assert.equal(first.head,3);
  assert.deepEqual(first.events.map(e=>e.seq),[1,2]);
  assert.ok(!JSON.stringify(first).includes('secret'));
  const cursor={position:2,source_id:'host',event_id:'id2'};
  assert.deepEqual(batch(db,cursor).events.map(e=>e.seq),[3]);
  assert.throws(()=>batch(db,{...cursor,event_id:'invalid'}),/checkpoint/);
  db.exec('DELETE FROM daming_events WHERE sequence=2');
  assert.throws(()=>batch(db,{position:0}),/gap/);
  db.close();
});
