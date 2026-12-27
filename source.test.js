const {test}=require('node:test');
const assert=require('node:assert/strict');
const S=require('./source');
const config={views:[{title:'Lights',path:'lights',sections:[{cards:[{type:'custom:lc-master',id:'lamp',name:'Desk',card:{type:'markdown',title:'Master',content:'Sample',grid_options:{rows:5}}}]}]}]};
test('source location follows the view and nested master',()=>{
 const item=S.catalog(config,'test-panel').get('lamp');
 assert.equal(item.url,'/test-panel/lights');
 assert.equal(item.view,'Lights');
 assert.equal(item.name,'Desk');
});
test('local title and size do not mutate master',()=>{
 const m=S.catalog(config,'demo').get('lamp');
 const copy=S.resolve(m,{local_title:'Local',grid_options:{rows:3,columns:6}});
 assert.equal(copy.title,'Local');assert.equal(copy.grid_options.rows,3);
 assert.equal(m.card.title,'Master');assert.equal(m.card.grid_options.rows,5);
 assert.equal(S.resolve(m,{}).grid_options,undefined);
});
test('missing, duplicate and nested masters fail closed',()=>{
 assert.throws(()=>S.resolve(undefined,{}));
 assert.throws(()=>S.resolve(S.catalog({views:[...config.views,...config.views]},'demo').get('lamp'),{}));
 assert.throws(()=>S.resolve({card:{type:'grid',cards:[{type:'custom:lc-link'}]}},{}));
});
test('share a request and subscription, refresh once, release on last disconnect',async()=>{
 let calls=0,stops=0,updates=0,event;
 const h={connection:{subscribeEvents:async cb=>{event=cb;return ()=>stops++}},callWS:async()=>{calls++;return config}};
 const wait=()=>new Promise(r=>setTimeout(r,150));
 const cb=()=>data=>{assert.ok(data.has('lamp'));updates++};
 const a=S.watch(h,'demo',cb()),b=S.watch(h,'demo',cb());
 await wait();assert.equal(calls,1);assert.equal(updates,2);
 a();event({data:{url_path:'demo'}});event({data:{url_path:'demo'}});
 await wait();assert.equal(calls,2);assert.equal(updates,3);
 b();await wait();assert.equal(stops,1);
});
test('detach preserves local settings without retaining link metadata',()=>{
 const m=S.catalog(config,'demo').get('lamp');
 const link={type:'custom:lc-link',dashboard:'demo',id:'lamp',local_title:'Office',visibility:[{condition:'user',users:['test']}],grid_options:{columns:9,rows:4}};
 const copy=S.detach(m,link);
 assert.deepEqual(copy,{type:'markdown',content:'Sample',title:'Office',visibility:link.visibility,grid_options:link.grid_options});
 copy.visibility[0].users.pop();
 assert.equal(link.visibility[0].users.length,1);
 assert.equal(m.card.title,'Master');
});
test('detach fails closed for unresolved masters',()=>{
 for(const item of [undefined,null,{}])assert.throws(()=>S.detach(item,{}));
});
test('nested links expose view and source separately',()=>{
 const found=[];
 const card={type:'custom:lc-link',dashboard:'source',id:'lamp'};
 S.catalog({views:[{title:'Garage',cards:[{type:'vertical-stack',cards:[card]}]}]},'other',(c,v)=>found.push([c.dashboard,c.id,v.url,v.view]));
 assert.deepEqual(found,[['source','lamp','/other/0','Garage']]);
});
test('separate connections never share card data after access denial', async()=>{
 const stop=[];
 try {
  const request = (callWS)=>new Promise(resolve=>{
   const connection={subscribeEvents:async()=>()=>{}};
   stop.push(S.watch({connection,callWS},'shared',(data,error)=>resolve({data,error})));
  });
  const [yes,no]=await Promise.all([request(async()=>config),request(async()=>{throw Error('denied')})]);
  assert.ok(yes.data.has('lamp'));
  assert.equal(no.data,undefined);
  assert.match(no.error,/unavailable/);
 } finally {stop.forEach(fn=>fn())}
});
test('a late response cannot replace a newer config or reach a removed card',async()=>{
 let event,finish,started;
 const first=new Promise(r=>started=r);
 const pending=new Promise(r=>finish=r);
 let calls=0,updates=0;
 const h={connection:{subscribeEvents:async cb=>{event=cb;return ()=>{}}},callWS:async()=>{
  if(++calls===1){started();return pending}
  return config;
 }};
 const stop=S.watch(h,'demo',data=>{updates++;assert.ok(data.has('lamp'))});
 await first;
 event({data:{url_path:'demo'}});
 await new Promise(r=>setTimeout(r,150));
 finish({views:[]});
 await new Promise(r=>setImmediate(r));
 stop();
 assert.equal(updates,1);
});
