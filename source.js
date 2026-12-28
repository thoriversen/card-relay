'use strict';
const LCSource = (() => {
  const isMaster=t=>t==='custom:card-relay-master'||t==='custom:lc-master';
  const isLink=t=>t==='custom:card-relay-link'||t==='custom:lc-link';
  const valid = s => typeof s === 'string' && /^[a-z0-9_-]+$/i.test(s);
  function same(a,b){
    if(a===b)return true;
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
  }
  function catalog(config, path, visit) {
    if (!valid(path) || !Array.isArray(config?.views)) throw Error('Invalid dashboard');
    const entries = new Map();
    function scan(obj, view, index) {
      if (!obj || typeof obj !== 'object') return;
      if (isMaster(obj.type) || (visit && isLink(obj.type))) {
        if (!obj.id) return;
        const segment = view.path || String(index);
        const item = {id:obj.id, name:obj.name || obj.id, card:obj.card,
          view:view.title || segment, url:'/'+path+'/'+encodeURIComponent(segment)};
        if(isLink(obj.type))return visit(obj,item);
        const previous=entries.get(obj.id);
        if(previous===undefined)entries.set(obj.id,item);
        else if(previous && same(previous.card,item.card)){
          previous.duplicate=true;
        }else entries.set(obj.id,null);
        return;
      }
      Object.values(obj).forEach(x=>scan(x,view,index));
    }
    config.views.forEach((v,i)=>scan(v,v,i));
    return entries;
  }
  function independent(entries,config){
    const item=entries.get(config.id);
    if(item!==null&&!item?.duplicate)throw Error('No duplicate found. Reopen the editor.');
    const id=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
    if(entries.has(id))throw Error('Please try again.');
    const base=String(config.name||'Master').replace(/ \(copy(?: \d+)?\)$/,'');
    const names=new Set([...entries.values()].map(m=>m?.name));
    names.add(config.name);
    let name=base+' (copy)',i=2;
    while(names.has(name))name=base+' (copy '+(i++)+')';
    return {id,name};
  }
  function resolve(item, config) {
    if (item === null) throw Error('Conflicting masters. Edit the duplicate and choose Make independent master.');
    if (!item?.card?.type) throw Error('Master unavailable. Check the source dashboard and permissions.');
    const card=structuredClone(item.card);
    if (JSON.stringify(card).match(/"type":"custom:(?:card-relay|lc)-(master|link)"/)) throw Error('Nested Card Relay cards are disabled');
    if (card.visibility?.length) throw Error('Conditional visibility requires a separate linked card rule.');
    delete card.grid_options;
    if (config.local_title) card.title=config.local_title;
    if (config.grid_options) card.grid_options=structuredClone(config.grid_options);
    return card;
  }
  function detach(item,config){
    const card=resolve(item,config);
    for(const key of ['visibility','view_layout','layout_options']){
      if(Object.hasOwn(config,key))card[key]=structuredClone(config[key]);
    }
    return card;
  }
  const sessions=new WeakMap();
  function watch(h,path,callback) {
    if (!valid(path)) throw Error('Choose a source dashboard');
    const conn=h.connection;
    let sources=sessions.get(conn);
    if (!sources) sessions.set(conn,sources=new Map());
    let channel=sources.get(path);
    if (!channel) {
      const clients=new Set();
      let version=0, timer;
      const refresh=()=>{
        clearTimeout(timer);
        const current=++version;
        timer=setTimeout(async()=>{
          let data,error;
          try { data=catalog(await h.callWS({type:'lovelace/config',url_path:path}),path); }
          catch { error='Source unavailable. Check your access and dashboard path.'; }
          if (current!==version) return;
          channel.result=[data,error];
          for (const fn of clients) fn(data,error);
        },80);
      };
      const unsub=conn.subscribeEvents(e=>{
        if (!e?.data?.url_path || e.data.url_path===path) refresh();
      },'lovelace_updated').catch(()=>null);
      conn.addEventListener?.('ready',refresh);
      channel={clients,close(){
        version++;clearTimeout(timer);sources.delete(path);
        conn.removeEventListener?.('ready',refresh);unsub.then(fn=>fn?.());
      }};
      sources.set(path,channel);refresh();
    }
    channel.clients.add(callback);
    if(channel.result) callback(...channel.result);
    return ()=>{channel.clients.delete(callback);if(!channel.clients.size)channel.close()};
  }
  return {isMaster,isLink,catalog,independent,resolve,detach,watch};
})();
if(typeof module!=='undefined') module.exports=LCSource;
