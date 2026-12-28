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
'use strict';
if (!customElements.get('card-relay-master')) {
const {isMaster,isLink}=LCSource;
const el=(parent,tag,text)=>{
  const e=document.createElement(tag);if(text!=null)e.textContent=text;parent.append(e);return e;
};
class Base extends HTMLElement {
  constructor(){super();this.root=this.attachShadow({mode:'open'})}
  set hass(h){
    const changed=h.connection!==this.h?.connection;
    this.h=h;
    if(this.child)this.child.hass=h;
    if(changed)this.restart();
  }
  setConfig(c){if(JSON.stringify(this.c)===JSON.stringify(c))return;this.c=c;this.restart()}
  connectedCallback(){this.restart()}
  disconnectedCallback(){this.stop?.();this.stop=null;this.seq=(this.seq||0)+1}
  restart(){
    this.disconnectedCallback();
    if(!this.isConnected||!this.h||!this.c)return;
    this.child=null;this.root.replaceChildren();
    this.start();
  }
}
class Card extends Base {
  static getConfigElement(){return document.createElement('card-relay-editor')}
  getGridOptions(){return {columns:12,rows:'auto',min_columns:1,min_rows:1}}
  getCardSize(){return this.child?.getCardSize?.()||3}
  start(){
    this.last=null;
    const fixed=Number(this.c.grid_options?.rows)>0;
    this.style.display='block';this.style.height=fixed?'100%':'auto';
    if(isMaster(this.c.type)&&!this.c.card?.type)return this.error('Choose a card for this master in the editor.');
    if(isMaster(this.c.type))return this.show({card:this.c.card});
    if(!this.c.dashboard||!this.c.id)return this.error('Select a master card');
    try{this.stop=LCSource.watch(this.h,this.c.dashboard,(items,error)=>{
      if(error)this.error(error);else this.show(items.get(this.c.id));
    })}catch(e){this.error(e.message)}
  }
  mount(card){
    const n=Number(String(this.c.content_scale).replace(',','.'));
    const factor=n>=0.1&&n<=4?n:1;
    if(!isLink(this.c.type)||factor===1)return this.root.replaceChildren(card);
    const frame=document.createElement('div');
    frame.style.cssText='width:100%;min-width:0;container-type:inline-size';
    const inner=el(frame,'div');
    if(Number(this.c.grid_options?.rows)>0)frame.style.height=inner.style.height='100%';
    inner.append(card);
    inner.style.zoom=String(factor);
    this.root.replaceChildren(frame);
  }
  error(text){
    this.seq++;this.last=null;this.child=null;this.root.replaceChildren();
    const box=el(this.root,'ha-card');el(box,'div',text).style.padding='16px';
  }
  async show(item){
    try{
      const data=LCSource.resolve(item,this.c), key=JSON.stringify(data);
      if(key===this.last)return;
      this.last=key;const seq=++this.seq;
      const helpers=await window.loadCardHelpers();
      if(seq!==this.seq||!this.isConnected)return;
      const card=helpers.createCardElement(data);
      card.hass=this.h;this.child=card;
      if(Number(this.c.grid_options?.rows)>0)card.style.height='100%';
      this.mount(card);
    }catch(e){this.error(e.message)}
  }
}
class Editor extends Base {
  async checkMaster(){
    const epoch=this.seq,path=location.pathname.split('/')[1],id=this.c.id;
    const active=()=>epoch===this.seq&&this.isConnected&&this.c.id===id;
    const read=async()=>LCSource.catalog(await this.h.callWS({
      type:'lovelace/config',url_path:path==='lovelace'?null:path
    }),path);
    const box=el(this.root,'section');
    const status=el(box,'p','Checking master ID…');
    const retry=()=>{
      box.replaceChildren();
      el(box,'p','Unable to verify this master. Editing is locked until the dashboard can be checked.');
      el(box,'button','Retry').onclick=()=>this.restart();
    };
    try{
      const item=(await read()).get(id);
      if(!active())return;
      if(item!==null&&!item?.duplicate){
        box.remove();
        this.start(true);
        return;
      }
      status.remove();
      box.setAttribute('role','alert');
      el(box,'strong','Duplicate master ID');
      el(box,'p','Editing is locked. Open the copy you want to make independent. The other master keeps its ID and existing links.');
      el(box,'p','Only this card will get a new ID and a new name when you save. Cancel to leave it unchanged.');
      const button=el(box,'button','Make independent master');
      button.type='button';
      button.onclick=async()=>{
        if(!active()||button.disabled)return;
        button.disabled=true;
        try{
          const entries=await read();
          if(!active())return;
          const patch=LCSource.independent(entries,this.c);
          this.change(patch,true);
        }catch{
          if(active()){
            box.replaceChildren();
            el(box,'p','The duplicate could not be verified. No changes were made.');
            el(box,'button','Check again').onclick=()=>this.restart();
          }
        }
      };
    }catch{if(active())retry()}
  }
  change(patch,redraw=false){
    this.c={...this.c,...patch};
    this.dispatchEvent(new CustomEvent('config-changed',{detail:{config:this.c},bubbles:true,composed:true}));
    if(redraw)this.restart();
  }
  async usage(box){
    const epoch=this.seq,path=location.pathname.split('/')[1],id=this.c.id;
    const active=()=>epoch===this.seq&&box.isConnected;
    const status=el(box,'p','Checking saved dashboards…');
    try{
      const list=await this.h.callWS({type:'lovelace/dashboards/list'});
      const queue=new Map(list.filter(d=>d.url_path).map(d=>[d.url_path,d.title||d.url_path]));
      if(!queue.has(path))queue.set(path,path);
      if(!queue.has('lovelace'))queue.set('lovelace','Overview');
      const jobs=[...queue],rows=[];
      const failed=[];
      const worker=async()=>{
        while(active()&&jobs.length){
          const [key,title]=jobs.shift();
          try{
            const data=await this.h.callWS({type:'lovelace/config',url_path:key==='lovelace'?null:key});
            if(data?.strategy?.type&&!Array.isArray(data.views))continue;
            LCSource.catalog(data,key,(card,item)=>{
              if(card.dashboard===path&&card.id===id)rows.push({url:item.url,label:[title,item.view,card.local_title].filter(Boolean).join(' → ')});
            });
           }catch(err){
            const reason=err?.code|| (err?.message==='Invalid dashboard'?'No view list':'Load failed');
            failed.push(title+' ('+key+'): '+reason);
          }
        }
      };
      await Promise.all([worker(),worker()]);
      if(!active())return;
      status.remove();
      if(!rows.length)el(box,'p','No links found in the dashboards checked.');
      for(const row of rows.sort((a,b)=>a.label.localeCompare(b.label))){
        const a=el(box,'a',row.label+' ↗');a.href=row.url;a.target='_blank';a.rel='noopener noreferrer';
      }
      for(const problem of failed)el(box,'p','Could not check '+problem);
    }catch{status.textContent='Could not load the dashboard list.'}
  }
  field(key,label,placeholder=''){
    const input=el(el(this.root,'label',label),'input');
    input.value=this.c[key]||'';input.placeholder=placeholder;
    input.oninput=()=>this.change({[key]:input.value});return input;
  }
  start(checked=false){
    if(!checked)el(this.root,'style',':host{display:block}input,select,button{box-sizing:border-box;font:inherit;width:100%;margin:4px 0 0;padding:10px;border:1px solid var(--divider-color);border-radius:8px;color:inherit;background:var(--card-background-color)}a,button{color:var(--primary-color)}p{overflow-wrap:anywhere}button{cursor:pointer}label,section{display:block;margin:0 0 16px}section{line-height:1.45}section a{display:block;margin-top:4px}p{margin:4px 0;line-height:1.4}label:has(+p){margin-bottom:0}section:last-child{padding-top:12px;border-top:1px solid var(--divider-color)}button:disabled{opacity:.55}');
    if(isMaster(this.c.type)&&this.c.id&&!checked){
      this.checkMaster();
      return;
    }
    if(isMaster(this.c.type)){
      this.field('name','Master name');
      if(this.c.card&&this.c.id){
        const box=el(this.root,'section');el(box,'strong','Linked copies');this.usage(box);
      }
      if(!this.c.card&&!customElements.get('hui-card-picker')){
        const epoch=this.seq;
        const note=el(this.root,'p','Loading card picker…');
        window.loadCardHelpers().then(async helpers=>{
          const stack=helpers.createCardElement({type:'vertical-stack',cards:[]});
          await customElements.whenDefined('hui-vertical-stack-card');
          await customElements.get('hui-vertical-stack-card').getConfigElement();
          if(epoch!==this.seq)return;
          if(!customElements.get('hui-card-picker'))throw Error();
          this.restart();
        }).catch(()=>{note.textContent='Card picker unavailable. Please reload the dashboard.'});
        return;
      }
      const nested=document.createElement(this.c.card?'hui-card-element-editor':'hui-card-picker');
      this.child=nested;nested.hass=this.h;nested.lovelace=this.lovelace?.config??this.lovelace??{views:[]};
      if(this.c.card)nested.value=this.c.card;
      nested.addEventListener('config-changed',ev=>{
        ev.stopPropagation();const card=ev.detail?.config;
        if(!card||ev.detail.error)return;
        if(isMaster(card.type)||isLink(card.type)){el(this.root,'p','Choose a regular card.');return}
        this.change({card},!this.c.card);
      });
      this.root.append(nested);
      if(this.c.card)el(this.root,'button','Choose a different card').onclick=()=>this.change({card:null},true);
      return;
    }
    const source=el(el(this.root,'label','Source dashboard'),'select');
    const picker=el(el(this.root,'label','Master card'),'select');
    const info=el(this.root,'section','Select a dashboard, then choose a master card.');
    const labels=new Map();
    source.add(new Option('Choose a dashboard',''));
    if(this.c.dashboard)source.add(new Option(this.c.dashboard,this.c.dashboard,true,true));
    const epoch=this.seq;
    this.h.callWS({type:'lovelace/dashboards/list'}).then(list=>{
      if(this.seq!==epoch)return;
      for(const d of list){
        labels.set(d.url_path,d.title||d.url_path);
        if(d.url_path===this.c.dashboard)source.options[1].text=labels.get(d.url_path);
        else source.add(new Option(d.title||d.url_path,d.url_path));
      }
      describe();
    }).catch(()=>{if(this.seq===epoch)el(this.root,'p','Dashboard list unavailable.')});
    source.onchange=()=>this.change({dashboard:source.value,id:''},true);
    picker.onchange=()=>this.change({id:picker.value},true);
    let entries;
    const action=el(this.root,'section');
    const detach=el(action,'button','Detach from master');
    detach.type='button';detach.disabled=true;
    el(action,'p','Detach and save to make this card independent. It will keep its title and size but stop receiving updates from the master.');
    detach.onclick=()=>{
      if(this.seq!==epoch)return;
      try{
        const config=LCSource.detach(entries?.get(this.c.id),this.c);
        this.dispatchEvent(new CustomEvent('config-changed',{detail:{config},bubbles:true,composed:true}));
      }catch(e){info.textContent=e.message}
    };
    const describe=()=>{
      detach.disabled=true;
      if(!entries)return;
      const item=entries.get(this.c.id);info.replaceChildren();
      if(!item){info.textContent=item===null?'Duplicate master ID':this.c.id?'Master unavailable':'Select a master card';return}
      try{LCSource.resolve(item,this.c);detach.disabled=false}catch(e){info.textContent=e.message;return}
      el(info,'strong','Master location');
      el(info,'p',[labels.get(this.c.dashboard)||this.c.dashboard,item.view,item.name].join(' → '));
      const a=el(info,'a','Open master view ↗');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';
    };
    if(this.c.dashboard)try{
      this.stop=LCSource.watch(this.h,this.c.dashboard,(data,error)=>{
        detach.disabled=true;entries=data;picker.replaceChildren(new Option('Choose a master',''));
        if(error){info.textContent=error;return}
        for(const [id,m] of data)if(m)picker.add(new Option(m.name+' · '+m.view,id));
        picker.value=this.c.id||'';describe();
      });
    }catch(e){info.textContent=e.message}
    this.field('local_title','Title for this copy (optional)','Use the master title');
    el(this.root,'p','Leave blank to follow the master title. Change the size of this copy under Layout.').style.marginBottom='18px';
    const amount=this.field('content_scale','Content scale','1.00');
    amount.inputMode='decimal';
    if(!amount.value)amount.value='1.00';
    const apply=()=>{
      const value=Number(amount.value.trim().replace(',','.')||1);
      if(!(value>=0.1&&value<=4)){
        amount.setCustomValidity('Enter a number from 0.10 to 4.00.');
        return amount.reportValidity();
      }
      amount.setCustomValidity('');
      amount.value=String(value);
      if(this.c.content_scale!==value)this.change({content_scale:value});
    };
    amount.oninput=()=>amount.setCustomValidity('');
    amount.onchange=apply;
    amount.onkeydown=e=>{
      if(e.key==='Enter'){e.preventDefault();apply()}
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){
        e.preventDefault();
        const v=Number(amount.value.replace(',','.')||1);
        amount.value=Math.min(4,Math.max(0.1,(Math.round(v*100)+(e.key==='ArrowUp'?1:-1))/100)).toFixed(2);
        apply();
      }
    };
    el(this.root,'p','1 keeps the original size. Use 0.95 for 5% smaller or 1.10 for 10% larger.').style.marginBottom='16px';
    this.root.append(action);
  }
}
customElements.define('card-relay-editor',Editor);
customElements.define('card-relay-master',class extends Card {
  static getStubConfig(){return {id:crypto.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),name:'New master'}}
});
customElements.define('card-relay-link',class extends Card {
  static getStubConfig(){return {dashboard:'',id:''}}
});
for(const kind of ['master','link']){
  const Tag=customElements.get('card-relay-'+kind);
  if(!customElements.get('lc-'+kind))customElements.define('lc-'+kind,class extends Tag {});
}
window.customCards=window.customCards||[];
window.customCards.push({type:'card-relay-master',name:'Card Relay: Master',description:'Edit one card for multiple dashboards.'},{type:'card-relay-link',name:'Card Relay: Link',description:'Display a master with a local layout.'});
}
