import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const [entry,output,moduleName,config] = process.argv.slice(2);
const dir = fileURLToPath(new URL('.',import.meta.url));
const licenses = await Promise.all([
  new URL('../../../LICENSES/MIT.txt',import.meta.url),
  new URL('node_modules/esbuild/LICENSE.md',import.meta.url),
].map(url=>readFile(url,'utf8')));
const result = await build({
  entryPoints:[resolve(entry)], bundle:true, write:false, format:'iife', platform:'browser', globalName:moduleName || undefined,
  banner:{js:'/*! '+licenses.join('\n\n')+' */'}, target:'es2022', charset:'utf8', metafile:true, minify:true, legalComments:'inline',
  define:config ? {TD2_SIM_RELEASE:await readFile(config,'utf8')} : {},
  plugins:[{name:'huiji-native',setup(builder) {
    for (const [filter,local] of [[/^\.\/platform\.mjs$/,'platform.mjs'],[/^\.\/compatibility\.mjs$/,'native-only.mjs']]) {
      builder.onResolve({filter},()=>({path:join(dir,local)}));
    }
  }}],
});
const inputs = Object.keys(result.metafile.inputs).map(p=>p.replaceAll('\\','/')).sort();
if (inputs.some(p=>/compat\/d2bt|\.upstream|reference\/options\.json/.test(p))) {
  throw new Error('Research compatibility input in public bundle');
}
await writeFile(output,result.outputFiles[0].contents);
await writeFile(output+'.inputs.json',JSON.stringify(inputs));
