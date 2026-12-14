'use strict';
const fs = require('node:fs');
const {buildSync} = require('../damage_simulator/huiji/node_modules/esbuild');
const {frame, release, minify} = JSON.parse(fs.readFileSync(0,'utf8'));
const options = {
  bundle:true, write:false, format:'iife', charset:'utf8', legalComments:'none',
  define:{TD2_ATLAS_FRAME:JSON.stringify(frame), TD2_ATLAS_DATA:JSON.stringify(release)},
  minifyIdentifiers:minify, minifyWhitespace:minify
};
const entry = release ? 'online.js' : 'local.js';
process.stdout.write(buildSync({...options,entryPoints:[__dirname+'/'+entry]}).outputFiles[0].contents);
