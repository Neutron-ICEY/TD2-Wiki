import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {compare, exportEvents, readEventExport, readProjection, simulate, Unsupported} from '../../simulator/index.mjs';

const dataset = new URL('../../data/damage-simulator/projection.json',import.meta.url);

export async function execute(action,inputPath) {
  const input = JSON.parse(await readFile(inputPath,'utf8'));
  if (action === 'read-events') {
    const {stats,totals,bundle} = readEventExport(input);
    return {runId:bundle.runId,stats,totals};
  }
  const catalog = await readProjection(await readFile(dataset));
  if (action === 'compare') return compare(catalog,input.builds,input.scenario,input.metric);
  if (action === 'summary') {
    return input.builds.map(build => {
      try {
        const r = simulate(catalog,build,input.scenario);
        return {id:build.id,uid:r.weapon.uid,kind:r.kind,shot:r.shot??r.mix,static:r.static??null,
          stats:r.stats??null,totals:r.totals??null,ttk:r.ttk,clock:r.clock,datasetRevision:r.datasetRevision};
      } catch (error) {
        if (error instanceof Unsupported) return {id:build.id,uid:build.uid,status:'unsupported',reasons:error.reasons};
        throw error;
      }
    });
  }
  if (!['simulate','events'].includes(action) || input.builds?.length !== 1) {
    throw new Error('Use simulate/events with one build, summary/compare with a build list, or read-events with an event export.');
  }
  const result = simulate(catalog,input.builds[0],input.scenario);
  return action === 'events' ? exportEvents(result) : result;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [action,path] = process.argv.slice(2);
    if (!path) throw new Error('Usage: node tools/damage_simulator/run.mjs ACTION INPUT.json');
    process.stdout.write(JSON.stringify(await execute(action,path),null,2)+'\n');
  } catch (error) {
    process.stderr.write(error.message+'\n');
    process.exitCode = 1;
  }
}
