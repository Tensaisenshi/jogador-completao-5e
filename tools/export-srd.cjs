// Abrir apenas cópias do SRD 2014. Nunca bloquear os bancos da instalação.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const data=process.env.FOUNDRY_DATA || path.join(process.env.USERPROFILE,'AppData/Local/FoundryVTT/Data');
const app=process.env.FOUNDRY_APP || path.join(process.env.ProgramFiles,'Foundry Virtual Tabletop/resources/app');
const {ClassicLevel}=require(process.env.FOUNDRY_LEVEL || path.join(app,'node_modules/classic-level'));
const local=path.join(__dirname,'../private');
const system=path.join(data,'systems/dnd5e');
async function main(){
  assert.equal(require(path.join(system,'system.json')).version,'6.1.2');
  fs.mkdirSync(local,{recursive:true});
  const temp=fs.mkdtempSync(path.join(local,'srd-')), rows={};
  const texts=path.join(local,'textos-pt.json');
  const pt=fs.existsSync(texts)?JSON.parse(fs.readFileSync(texts,'utf8')):{};
  try {
    for(const pack of ['items','tradegoods']){
      const dir=path.join(temp,pack);
      fs.cpSync(path.join(system,'packs',pack),dir,{recursive:true});
      const db=new ClassicLevel(dir,{createIfMissing:false,valueEncoding:'json'});
      try {
        for await(const [key,item] of db.iterator({gte:'!items!',lt:'!items"'})){
          assert.equal(key,'!items!'+item._id);
          item.effects=await Promise.all(item.effects.map(id=>db.get('!items.effects!'+item._id+'.'+id)));
          assert(item.effects.every(Boolean) && !rows[item._id]);
          rows[item._id]={pack,item,pt:pt[item._id]};
        }
      } finally {await db.close();}
    }
    fs.writeFileSync(path.join(local,'srd.json'),JSON.stringify(rows));
    console.log(Object.keys(rows).length,'modelos do SRD disponíveis.');
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1});
