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
 const changed=structuredClone(config.views[0]);
 changed.sections[0].cards[0].card.content='Conflict';
 assert.throws(()=>S.resolve(S.catalog({views:[...config.views,changed]},'demo').get('lamp'),{}),/Conflicting/);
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
test('both generations of masters and links interoperate',()=>{
 for(const a of ['lc','card-relay'])for(const b of ['lc','card-relay']){
  const data=structuredClone(config),cards=data.views[0].sections[0].cards;
  cards[0].type='custom:'+a+'-master';
  cards.push({type:'custom:'+b+'-link',dashboard:'demo',id:'lamp'});
  const found=[];
  const entries=S.catalog(data,'demo',link=>found.push(link));
  assert.deepEqual(found,[cards[1]]);
  assert.equal(S.resolve(entries.get(found[0].id),found[0]).title,'Master');
  for(const card of cards)assert.throws(()=>S.resolve({card:{type:'grid',cards:[card]}},{}),/Nested/);
  cards.push({...cards[0],type:'custom:'+b+'-master'});
  assert.equal(S.catalog(data,'demo').get('lamp').duplicate,true);
 }
});
test('only canonical names are selectable and legacy elements inherit their editors',()=>{
 const registry=new Map(),window={};
 const customElements={get:k=>registry.get(k),define(k,v){
  assert.ok(!registry.has(k)&&![...registry.values()].includes(v));registry.set(k,v);
 }};
 const fs=require('node:fs');
 require('node:vm').runInNewContext(fs.readFileSync('cards.js','utf8'),{window,customElements,LCSource:S,HTMLElement:class {}});
 assert.equal(window.customCards.map(c=>c.type).join(','),'card-relay-master,card-relay-link');
 for(const k of ['master','link']){
  const current=registry.get('card-relay-'+k),legacy=registry.get('lc-'+k);
  assert.ok(legacy.prototype instanceof current);
  assert.equal(legacy.getConfigElement,current.getConfigElement);
 }
});
test('scaling is manual, link-only and independent of width',()=>{
 const registry=new Map();
 const element=()=>({style:{},clientWidth:213,append(c){this.child=c}});
 const customElements={get:k=>registry.get(k),define:(k,v)=>registry.set(k,v)};
 require('node:vm').runInNewContext(require('node:fs').readFileSync('cards.js','utf8'),{
  window:{},customElements,LCSource:S,HTMLElement:class {},document:{createElement:element}
 });
 const instance=Object.create(registry.get('card-relay-link').prototype);
 let rendered;
 instance.root={replaceChildren(x){rendered=x}};
 const card=element();
 for(const c of [{type:'custom:card-relay-link'},{type:'custom:lc-link',scale_content:false},{type:'custom:card-relay-master',scale_content:true}]){
  instance.c=c;instance.mount(card);assert.equal(rendered,card);
 }
 for(const value of [0.95,'0,95']){
  instance.c={type:'custom:card-relay-link',content_scale:value};
  instance.mount(card);assert.equal(rendered.child.style.zoom,'0.95');
 }
 for(const value of [0.75,1.25]){
  instance.c={type:'custom:lc-link',scale_content:true,reference_width:320,content_scale:value};
  instance.mount(card);assert.equal(rendered.child.style.zoom,String(value));
 }
 for(const value of [1,0,9,'bad']){
  instance.c={type:'custom:card-relay-link',content_scale:value};
  instance.mount(card);assert.equal(rendered,card);
 }
});
test('identical duplicates preserve the existing link before and after splitting',()=>{
 const data=structuredClone(config),cards=data.views[0].sections[0].cards;
 const original=structuredClone(cards[0]),link={id:'lamp',dashboard:'demo',local_title:'Hall'};
 const before=S.resolve(S.catalog(data,'demo').get(link.id),link);
 const copy=structuredClone(original);
 copy.card=Object.fromEntries(Object.entries(copy.card).reverse());
 cards.push(copy,{...original,id:'taken',name:'Desk (copy)'});
 const entries=S.catalog(data,'demo');
 assert.deepEqual(S.resolve(entries.get(link.id),link),before);
 Object.assign(copy,S.independent(entries,copy));
 assert.notEqual(copy.id,link.id);
 assert.equal(copy.name,'Desk (copy 2)');
 copy.card.content='Independent';
 const after=S.catalog(data,'demo');
 assert.deepEqual(cards[0],original);
 assert.deepEqual(S.resolve(after.get(link.id),link),before);
 assert.equal(S.resolve(after.get(copy.id),{}).content,'Independent');
 assert.throws(()=>S.independent(after,original));
 assert.throws(()=>S.independent(new Map(),copy));
});
function editorFixture(){
 const registry=new Map(),events=[];
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.isConnected=true;this.style={}}
  attachShadow(){return new Element('shadow')}
  append(el){this.children.push(el);el.parent=this}
  replaceChildren(){this.children=[]}
  remove(){this.parent.children=this.parent.children.filter(c=>c!==this)}
  setAttribute(){}
  addEventListener(){}
  dispatchEvent(event){events.push(event)}
  all(){return [this,...this.children.flatMap(c=>c.all())]}
 }
 const customElements={get:k=>registry.get(k),define:(k,v)=>registry.set(k,v)};
 require('node:vm').runInNewContext(require('node:fs').readFileSync('cards.js','utf8'),{
  window:{},customElements,LCSource:S,HTMLElement:Element,document:{createElement:t=>new Element(t)},
  location:{pathname:'/demo/lights'},CustomEvent:class{constructor(type,opts){Object.assign(this,opts,{type})}}
 });
 const editor=new (registry.get('card-relay-editor'))();
 const cfg=structuredClone(config.views[0].sections[0].cards[0]);
 const data=structuredClone(config);
 data.views[0].sections[0].cards.push(structuredClone(cfg));
 editor.h={callWS:async req=>req.type==='lovelace/config'?data:[]};
 editor.setConfig(cfg);
 return {editor,events,data,cfg,find:t=>editor.root.all().find(e=>e.textContent===t||e.tag===t)};
}
const tick=()=>new Promise(r=>setImmediate(r));
test('visual editor locks before lookup and until explicit independent action',async()=>{
 const {editor,events,cfg,find}=editorFixture();
 assert.equal(find('input'),undefined);
 await tick();
 assert.ok(find('Duplicate master ID'));
 assert.equal(find('input'),undefined);
 assert.equal(find('hui-card-element-editor'),undefined);
 assert.equal(events.length,0);
 await find('Make independent master').onclick();
 await tick();
 assert.equal(events.length,1);
 assert.equal(events[0].type,'config-changed');
 assert.notEqual(editor.c.id,cfg.id);
 assert.equal(editor.c.name,'Desk (copy)');
 assert.equal(cfg.id,'lamp');
 assert.ok(find('hui-card-element-editor'));
});
test('stale button, cancel and failed checks cannot change a sole master',async()=>{
 for(const mode of ['removed','cancel','error']){
  const {editor,events,data,find}=editorFixture();
  await tick();
  const button=find('Make independent master');
  if(mode==='removed')data.views[0].sections[0].cards.pop();
  if(mode==='cancel')editor.disconnectedCallback();
  if(mode==='error')editor.h.callWS=async()=>{throw Error()};
  await button.onclick();
  assert.equal(events.length,0);
  assert.equal(find('input'),undefined);
 }
});
