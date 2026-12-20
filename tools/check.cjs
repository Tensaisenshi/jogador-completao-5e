const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'), mod=require('../module.json');
const {ClassicLevel}=require(process.env.FOUNDRY_LEVEL || path.join(process.env.ProgramFiles,'Foundry Virtual Tabletop/resources/app/node_modules/classic-level'));
const book=require('../src/conferencia-2014.json');
const mappings=require('../src/migracao.json'), srd=require('../private/srd.json');
const groups=require('../src/ordem-armas.json');
const weaponFolders=['Corpo a corpo simples','Corpo a corpo marciais',
  'Distância e arremesso simples','Distância e arremesso marciais','Munições','Outros'];
const rank=new Map();
for(const [group,{itens}] of groups.entries()) for(const [tie,id] of itens.entries()){
  assert(!rank.has(id),'Tipo repetido para '+id);
  rank.set(id,{group,tie});
}
const references={weights:0,prices:0,partial:0,dashes:0};
const currency={gp:100,sp:10,cp:1};
const activities=x=>Object.values(x.system.activities??{});
const part=x=>x.system.damage?.base;
const mean=x=>{
  let p=x.type==='weapon'?part(x):activities(x).find(a=>a.damage?.parts?.length)?.damage.parts[0];
  if(!p) return 0;
  if(p.number) return p.number*(p.denomination+1)/2;
  return Number.parseFloat(p.custom?.formula || p.bonus || '0');
};
function verifyWeaponOrder(items){
  let previous;
  for(const x of items){
    const id=x.system.identifier;
    assert(rank.has(id),'Falta definir o tipo de '+x.name);
    const {group,tie}=rank.get(id),damage=mean(x);
    assert(Number.isFinite(damage),x.name);
    if(previous){
      assert(group>=previous.group,'Ordem de tipos incorreta em '+x.name);
      if(group===previous.group){
        assert(damage>previous.damage || (damage===previous.damage && tie>previous.tie),
          'Ordem de dano ou desempate incorreta em '+x.name);
      }
    }
    previous={group,tie,damage};
  }
}

function verifyThrownWeapons(folders,items){
  // A rede de Aventura e Exploração não é uma segunda arma da pasta Armas.
  const weapons=items.filter(x=>folders.some(f=>f._id===x.folder) && x.type==='weapon'
    && x.system.properties.includes('thr'));
  const models=Object.values(srd).filter(({pack,item:x})=>pack==='items' && x.type==='weapon'
    && x.system.source.rules==='2014' && !x.system.container && x.system.properties.includes('thr')
    && !x.system.properties.includes('mgc')).map(({item})=>item.system);
  assert.equal(models.length,8);
  assert.equal(weapons.length,14);
  for(const model of models){
    const simple=model.type.value.startsWith('simple'), melee=model.type.value.endsWith('M');
    const ranged=folders[simple?2:3]._id;
    const expected=melee?[folders[simple?0:1]._id,ranged]:[ranged];
    const copies=weapons.filter(x=>x.system.identifier===model.identifier);
    assert.deepEqual(copies.map(x=>x.folder).sort(),expected.sort(),model.identifier);
    for(const x of copies){
      assert.equal(x.system.type.value,model.type.value);
      assert.deepEqual(x.system,copies[0].system,x.name);
      assert.equal(x.name,copies[0].name);
      assert.equal(x.img,copies[0].img);
    }
  }
}
function verifyPack(pack,folders,entries){
  const roots=folders.filter(f=>!f.folder);
  assert.equal(roots.length,pack.name==='itens'?10:2);
  assert(folders.every(f=>!['Itens Comuns','Itens Mágicos'].includes(f.name)));
  const children=id=>folders.filter(f=>f.folder===id).sort((a,b)=>a.sort-b.sort);
  const categories=children(null);
  const items=[...entries].filter(([k])=>k.startsWith('!items!')).map(([,x])=>x);
  assert.equal(items.length,pack.name==='itens'?255:71);
  const rapiers=items.filter(x=>x.system.identifier==='rapier');
  assert.equal(rapiers.length,1,pack.name);
  assert.equal(rapiers[0].img,`modules/${mod.id}/images/rapieira.webp`);
  const pulleys=items.filter(x=>x.system.identifier==='block-and-tackle');
  assert.equal(pulleys.length,pack.name==='itens'?1:0);
  if(pulleys.length){
    const x=pulleys[0], folder=entries.get('!folders!'+x.folder);
    assert.equal(x.name,'Roldana e Polias');
    assert.equal(x.img,'icons/sundries/survival/climbing-anchor-steel-grey.webp');
    assert.deepEqual(x.system.weight,{value:2.5,units:'kg'});
    assert.deepEqual(x.system.price,{value:1,denomination:'gp'});
    assert.equal(activities(x)[0].type,'utility');
    assert.equal(folder.name,'Outras Ferramentas');
    assert.equal(entries.get('!folders!'+folder.folder).name,'Ferramentas');
  }
  for(const folder of folders){
    assert.equal(folder.color,null);
    let depth=1,cur=folder;
    while(cur.folder){cur=entries.get('!folders!'+cur.folder);assert(++depth<=2);}
    assert(roots.includes(cur));
  }
  for(const [group,sub] of Object.entries({
    'Armaduras e Escudos':['Leves','Médias','Pesadas'],
    'Armas':weaponFolders
  })){
    const parent=categories.find(f=>f.name===group);
    assert.equal(parent.sorting,'m');
    assert.deepEqual(children(parent._id).map(f=>f.name),sub);
    if(group==='Armas') verifyThrownWeapons(children(parent._id),items);
    for(const folder of children(parent._id)){
      assert.equal(folder.sorting,'m');
      const sorted=items.filter(x=>x.folder===folder._id).sort((a,b)=>a.sort-b.sort);
      assert(sorted.length);
      assert.equal(new Set(sorted.map(x=>x.sort)).size,sorted.length);
      if(group==='Armas'){
        verifyWeaponOrder(sorted);
        continue;
      }
      const values=sorted.map(x=>x.system.armor.value);
      assert(values.every((v,i)=>Number.isFinite(v) && (!i||v>=values[i-1])),folder.name);
    }
  }
}
function verifySupplement(x,original){
  const r=book[x._id],rule=mappings[x._id],s=x.system;
  if('cost' in r && r.kg>0) return;
  if(!('cost' in r) || !('kg' in r)) references.partial++;
  const id=rule?.srd??original.flags.core.sourceId.split('.').at(-1);
  const src=srd[id].item.system;
  assert.equal(src.source.rules,'2014');
  const exact=rule?.metodo!=='adaptado';
  if(exact) assert.equal(s.identifier,src.identifier,x.name);
  if(!('cost' in r)){
    if(exact && src.price?.value>0){
      assert.deepEqual(s.price,src.price,x.name);
      references.prices++;
    } else assert.equal(s.price.value,0,x.name);
  }
  if(!r.kg){
    if(exact && src.weight?.value>0){
      assert.equal(src.weight.units,'lb');
      assert.equal(s.weight.value,src.weight.value/2,x.name);
      if('kg' in r) references.dashes++;
      references.weights++;
    } else assert.equal(s.weight.value,0,x.name);
  }
}
function verifyBook(x){
  const s=x.system,r=book[x._id],n=r.batch??1;
  if(r.cost){
    const price=s.price.value*currency[s.price.denomination]*s.quantity;
    assert.equal(s.quantity,n);
    assert(Math.abs(price-Number(r.cost.slice(0,-2))*currency[r.cost.slice(-2)])<1e-6,x.name);
  }
  if(r.kg>0) assert(Math.abs(s.weight.value*n-r.kg)<1e-6,x.name);
  if(r.art) assert.equal(x.img,r.art.path);
  if(r.armor){
    assert.equal(s.type.value,r.armor);
    assert.equal(s.armor.value,r.ac);
    assert.equal(s.strength??0,r.strength);
    assert.equal(s.properties.includes('stealthDisadvantage'),r.stealth);
    assert.equal(s.armor.dex,({heavy:0,medium:2})[r.armor]??null);
  }
  if(r.weapon){
    const dice=p=>p.number?p.number+'d'+p.denomination:p.bonus||'-';
    assert.equal(dice(part(x)),r.damage);
    assert.equal(part(x).types[0]??'',r.damageType);
    if(r.versatile) assert.equal(dice(s.damage.versatile),r.versatile);
    assert.equal(s.type.value,r.weapon);
    assert.deepEqual([...s.properties].sort(),[...r.properties].sort());
    if(r.range) assert.deepEqual([s.range.value,s.range.long],r.range);
    if(r.weapon.endsWith('M')) assert.equal(s.range.reach,r.properties.includes('rch')?3:1.5);
    const attack=activities(x).find(a=>a.type==='attack');
    assert.equal(Number(attack.range.value),s.range.value||s.range.reach);
  }
  const a=activities(x)[0];
  switch(s.identifier){
    case 'acid-vial': assert.equal(a.damage.parts[0].bonus,''); assert.equal(s.uses.max,'1'); break;
    case 'hunting-trap': case 'caltrops': case 'basic-poison': case 'ball-bearings':
      assert.equal(a.damage.onSave,'none');
      assert.equal(+a.save.dc.formula,({'hunting-trap':13,'caltrops':15,'basic-poison':10,'ball-bearings':10})[s.identifier]);
      break;
    case 'chain-10-feet': case 'lock': case 'hempen-rope-50-ft': case 'silk-rope-50-ft':
      assert.equal(a.type,'check');
      assert.equal(+a.check.dc.formula,({'chain-10-feet':20,lock:15})[s.identifier]??17);
      break;
    case 'potion-of-healing': assert.equal(a.healing.number+'d'+a.healing.denomination+'+'+a.healing.bonus,'2d4+2');break;
    case 'healers-kit': assert.equal(+s.uses.max,10);break;
    case 'lamp':assert.equal(+a.target.template.size,18);break;
    case 'portable-ram':assert.equal(+a.check.bonus,4);break;
    case 'net':assert.equal(s.hp.max,5);assert.equal(s.armor.value,10);break;
    case 'jug':assert.equal(s.capacity.volume.value,4);break;
  }
  if(['acid-vial','oil-flask','flask-of-holy-water','alchemists-fire'].includes(s.identifier)){
    assert.equal(+a.range.value,6); assert.equal(a.range.units,'m');
  }
}
async function check(){
  const {manifest,out}=require('./build-target.cjs')();
  const installed=require(path.join(out,'module.json'));
  assert.deepEqual(installed,manifest);
  assert.deepEqual({...installed,title:mod.title},mod);
  assert.equal(installed.title,process.argv.includes('--release')?mod.title:'! '+mod.title);
  assert.equal(mod.relationships,undefined);
  assert.equal(mod.dependencies,undefined);
  assert.deepEqual(mod.esmodules,['scripts/pastas.mjs']);
  for(const file of [...mod.esmodules,'images/rapieira.webp']){
    assert.deepEqual(fs.readFileSync(path.join(root,file)),fs.readFileSync(path.join(out,file)));
  }
  assert.equal(mod.packFolders.length,1);
  const [master]=mod.packFolders;
  assert.equal(master.name,mod.title);
  assert.deepEqual(master.folders,[{name:'Itens',sorting:'m',packs:['itens','itens-magicos']}]);
  assert.deepEqual([...master.packs,...master.folders[0].packs].sort(),mod.packs.map(p=>p.name).sort());
  const counts={items:0,folders:0,activities:0,effects:0,links:0};
  const uuids=new Set(), links=[];
  for(const pack of mod.packs.filter(p=>['itens','itens-magicos'].includes(p.name))){
    const legacy=fs.readFileSync(path.join(root,'src/legacy',path.basename(pack.path)+'.db'),'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line));
    const folders=new Map(legacy.filter(x=>x.name==='#[CF_tempEntity]').map(x=>[x.flags.cf.id,x.flags.cf]));
    const previous=new Map(legacy.filter(x=>x.name!=='#[CF_tempEntity]').map(x=>[x._id,x]));
    const expected=require(path.join(root,'private',pack.name+'.json'));
    const db=new ClassicLevel(path.join(out,pack.path),{createIfMissing:false,valueEncoding:'json'});
    try{
      const entries=new Map(await db.iterator().all());
      const realFolders=[...entries].filter(([k])=>k.startsWith('!folders!')).map(([,v])=>v);
      assert.equal(realFolders.length,folders.size);
      counts.folders+=realFolders.length;
      const spec=require(path.join(root,'src',pack.name,'estrutura.json'));
      for(const f of spec.folders) assert.deepEqual(entries.get('!folders!'+f._id),f);
      verifyPack(pack,realFolders,entries);
      for(const old of legacy.filter(x=>x.name!=='#[CF_tempEntity]')) assert(entries.has('!items!'+old._id));
      for(const old of expected){
        const x=entries.get('!items!'+old._id);
        assert(entries.has('!folders!'+x.folder));
        assert(!/modules\/(?!jogador-completao-5e\/)/i.test(JSON.stringify(x)),x.name);
        assert.equal(x.folder,spec.assignments[old._id]);
        verifyBook(x);
        verifySupplement(x,previous.get(x._id));
        assert.equal(x.system.weight.units,'kg');
        assert(!/"units":"(ft|lb|mi|lbs)"/.test(JSON.stringify(x.system)),x.name);
        if(x.type==='weapon') assert.equal(x.system.range.units,'m');
        if(x.name==='Arco Longo') assert.deepEqual([x.system.range.value,x.system.range.long],[45,180]);
        if(x.name==='Mochila') assert.deepEqual(x.system.capacity.weight,{value:15,units:'kg'});
        const uuid='Compendium.'+mod.id+'.'+pack.name+'.Item.'+x._id;
        assert(!uuids.has(uuid));
        uuids.add(uuid);
        counts.items++;
        for(const m of JSON.stringify(x).matchAll(/@UUID\[([^\]]+)\]/g)) links.push(m[1]);
        const activities=Object.values(x.system.activities||{});
        counts.activities+=activities.length;
        if(x.type==='weapon') assert(activities.some(a=>a.type==='attack'),x.name);
        assert(x.system.quantity>0 && x.system.price.value>=0 && x.system.weight.value>=0,x.name);
        const effects=x.effects.map(id=>entries.get('!items.effects!'+x._id+'.'+id));
        counts.effects+=effects.length;
        for(const e of effects) if(e.origin) assert.equal(e.origin,uuid);
        assert.deepEqual({...x,effects},old);
      }
      assert.equal(entries.size,realFolders.length+expected.length+expected.reduce((n,x)=>n+x.effects.length,0));
    } finally {await db.close();}
  }
  for(const target of links) assert(uuids.has(target),target);
  counts.links=links.length;
  assert.equal(counts.items,326);
  assert.equal(counts.folders,51);
  assert.equal(counts.activities,188);
  assert.equal(counts.effects,4);
  assert.equal(counts.links,14);
  assert.deepEqual(references,{weights:22,prices:11,partial:33,dashes:2});
  console.log(counts,references);
}
check().catch(e=>{console.error(e);process.exitCode=1});
