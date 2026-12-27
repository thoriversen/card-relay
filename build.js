const fs = require('node:fs');
const bundle = ['source.js','cards.js'].map(file =>
  fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trimEnd()
).join('\n')+'\n';
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/linked-cards.js',bundle);
