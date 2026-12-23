// Build a real Engine event log with synthetic commands, never a user workspace.
import { Engine } from '../../../packages/core/src/index.ts';
import { SqliteStore } from '../../../packages/store-sqlite/src/index.ts';
import { existsSync } from 'node:fs';
if (!process.argv[2] || existsSync(process.argv[2])) throw Error('new fixture path required');
const store=new SqliteStore(process.argv[2]);
try {
  const engine=new Engine(store);
  for (const [taskId,steps] of Object.entries({
    alpha:['planned','queued','running','reviewing','completed'],
    beta:['planned','queued','running','failed'],
    gamma:['planned','queued']
  })) {
    const context=id=>({taskId,sourceId:'test',eventId:taskId+'-'+id,runId:'run-'+taskId,
      attemptId:'attempt-1',occurredAt:new Date().toISOString()});
    engine.execute({type:'create_task',context:context('create'),title:'private-marker',goal:'private-marker'});
    for (const to of steps) engine.execute({type:'transition_task',context:context(to),
      expectedVersion:engine.getTask(taskId).version,to,reason:'fixture transition'});
  }
} finally { store.close(); }
