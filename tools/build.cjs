const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const hash = require('node:crypto').createHash;
const root = path.resolve(__dirname,'..');
const {manifest,out} = require('./build-target.cjs')();
const level = process.env.FOUNDRY_LEVEL || path.join(process.env.ProgramFiles || '', 'Foundry Virtual Tabletop','resources','app','node_modules','classic-level');
const { ClassicLevel } = require(level);
const json = x => JSON.stringify(x,null,2)+'\n';
const folderId = (pack,id) => hash('sha256').update(pack+':'+id).digest('hex').slice(0,16);

function importFolders(pack) {
  const data = fs.readFileSync(path.join(root,'src','legacy',path.basename(pack.path)+'.db'),'utf8')
    .trim().split(/\r?\n/).map(line=>JSON.parse(line));
  const folders = [], assignments = {};
  for (const doc of data) {
    const cf = doc.flags.cf;
    const id = folderId(pack.name,cf.id);
    if (doc.name === '#[CF_tempEntity]') {
      const parent = cf.folderPath?.at(-1);
      folders.push({_id:id,name:cf.name,type:'Item',folder:parent?folderId(pack.name,parent):null,
        color:null,sorting:cf.sorting || 'a',sort:folders.length*100000,flags:{}});
    } else {
      assert(!Object.hasOwn(assignments,doc._id));
      assignments[doc._id] = id;
    }
  }
  return {folders,assignments};
}

async function build() {
  assert.equal(manifest.id,'jogador-completao-5e');
  assert.equal(new Set(manifest.packs.map(p=>p.name)).size,manifest.packs.length);
  assert.equal(new Set(manifest.packs.map(p=>p.path)).size,manifest.packs.length);
  assert(!fs.existsSync(out),'Mova a compilação anterior para fora de dist antes de gerar outra.');
  const plans = manifest.packs.map(pack=>{
    assert.match(pack.path,/^packs\/[a-z0-9-]+$/);
    assert.equal(pack.system,'dnd5e');
    const file = path.join(root,'src',pack.name,'estrutura.json');
    if(!fs.existsSync(file)) throw new Error('Restaure pelo Git a estrutura ausente de '+pack.name);
    const {folders,assignments} = JSON.parse(fs.readFileSync(file,'utf8'));
    const byId = new Map(folders.map(f=>[f._id,f]));
    assert.equal(byId.size,folders.length);
    for(const f of folders) {
      assert.match(f._id,/^[a-zA-Z0-9]{16}$/);
      assert(f.name.trim() && f.type==='Item' && ['a','m'].includes(f.sorting));
      const seen = new Set();
      for(let id=f._id;id!==null;id=byId.get(id).folder) {
        assert(byId.has(id) && !seen.has(id),'Hierarquia inválida: '+f.name);
        seen.add(id);
      }
    }
    for(const id of Object.values(assignments)) assert(byId.has(id));
    if(['itens','itens-magicos'].includes(pack.name)) {
      const legacy = importFolders(pack);
      const additions=path.join(root,'src',pack.name,'adicionais.json');
      const extra=fs.existsSync(additions)?JSON.parse(fs.readFileSync(additions,'utf8')):{};
      assert.deepEqual(Object.keys(assignments).sort(),[...Object.keys(legacy.assignments),...Object.keys(extra)].sort());
      assert.equal(folders.length,legacy.folders.length);
      assert(folders.every(f=>f.folder || f.name!==pack.label));
      assert(legacy.folders.every(f=>byId.has(f._id)));
    }
    const items = Object.keys(assignments).length
      ? JSON.parse(fs.readFileSync(path.join(root,'private',pack.name+'.json'),'utf8')) : [];
    assert.deepEqual(items.map(x=>x._id).sort(),Object.keys(assignments).sort());
    const records = folders.map(value=>({type:'put',key:'!folders!'+value._id,value}));
    for(const item of items){
      assert.match(item._id,/^[a-zA-Z0-9]{16}$/);
      assert.equal(item.folder,assignments[item._id]);
      assert(Number.isInteger(item.sort));
      assert.equal(item.system.source.rules,'2014');
      assert(!item.flags.cf && !item.data && !item.permission && item.name.trim());
      const effects = item.effects.map(e=>e._id);
      for(const [id,a] of Object.entries(item.system.activities||{})){
        assert.equal(id,a._id);
        for(const link of a.effects||[]) assert(effects.includes(link._id),item.name);
      }
      for(const e of item.effects) {
        assert.match(e._id,/^[a-zA-Z0-9]{16}$/);
        records.push({type:'put',key:'!items.effects!'+item._id+'.'+e._id,value:e});
      }
      records.push({type:'put',key:'!items!'+item._id,value:{...item,effects}});
    }
    console.log(pack.name,folders.length,'pastas,',items.length,'itens');
    return {pack,records};
  });
  fs.mkdirSync(path.join(out,'packs'),{recursive:true});
  for(const {pack,records} of plans) {
    const dir = path.join(out,pack.path);
    const db = new ClassicLevel(dir,{valueEncoding:'json',errorIfExists:true});
    await db.open();
    try {await db.batch(records);}
    finally {await db.close();}
    const check = new ClassicLevel(dir,{createIfMissing:false,valueEncoding:'json'});
    try {
      assert.equal((await check.keys().all()).length,records.length);
      for(const {key,value} of records) assert.deepEqual(await check.get(key),value,key);
    } finally {await check.close();}
  }
  fs.cpSync(path.join(root,'images'),path.join(out,'images'),{recursive:true});
  for(const file of manifest.esmodules??[]){
    assert.match(file,/^scripts\/[a-z0-9-]+\.mjs$/);
    fs.mkdirSync(path.join(out,'scripts'),{recursive:true});
    fs.copyFileSync(path.join(root,file),path.join(out,file));
  }
  fs.writeFileSync(path.join(out,'module.json'),json(manifest));
  console.log('Estrutura verificada em',out);
}
build().catch(e=>{console.error(e);process.exitCode=1});
