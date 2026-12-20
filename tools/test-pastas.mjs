// Testa a atualização de uma aba já organizada pelo Foundry e o primeiro acesso ao mundo.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {organize} from '../scripts/pastas.mjs';

const moduleID = 'jogador-completao-5e';
const rootName = 'Jogador Completão 5e';
const ids = [moduleID+'.itens',moduleID+'.itens-magicos'];
const oldWorld = {
  folders:[{id:'root',name:rootName,parent:null},{id:'old',name:'Itens Mágicos',parent:'root'}],
  packs:[{id:ids[0],folder:null},{id:ids[1],folder:'old',sort:100000}]
};
class Collection extends Map {
  filter(fn) { return [...this.values()].filter(fn); }
  some(fn) { return [...this.values()].some(fn); }
}

function world(data=oldWorld) {
  const folders = new Collection(), packs = new Collection(), changes = [];
  let done = false, counter = 0;
  const setting = (mod,key) => assert.deepEqual([mod,key],[moduleID,'pastasItensV1']);
  const user = {id:'gm',isGM:true};
  const game = {
    user, users:{activeGM:user}, folders, packs, settings:{
      get(mod,key) { setting(mod,key); return done; },
      async set(mod,key,value) { setting(mod,key); changes.push('setting'); done=value; }
    }
  };
  const addFolder = ({id,name,parent,type='Compendium'}) => {
    const f = {
      id,name,type,get folder() {return folders.get(parent)??null;},
      async update(data) { changes.push('update'); Object.assign(this,data); return this; },
      async delete(options) {
        assert.deepEqual(options,{deleteSubfolders:false,deleteContents:false});
        assert(!packs.some(p=>p.folder===this));
        assert(!folders.some(c=>c.folder===this));
        changes.push('delete'); folders.delete(id);
      }
    };
    folders.set(id,f);
    return f;
  };
  const addPack = ({id,folder,sort=0}) => {
    packs.set(id,{
      collection:id, sort, get folder() {return folders.get(folder)??null;},
      async configure(data) {
        assert(ids.includes(id));
        assert.deepEqual(Object.keys(data).sort(),['folder','sort']);
        assert(folders.has(data.folder));
        changes.push(id); folder=data.folder; this.sort=data.sort;
      }
    });
  };
  data.folders.forEach(addFolder);
  data.packs.forEach(addPack);
  const create = async data => {
    changes.push('create');
    assert.equal(data.type,'Compendium');
    return addFolder({...data,id:'new'+(++counter),parent:data.folder});
  };
  const run = () => organize(game,create);
  const check = () => {
    const group=packs.get(ids[0]).folder;
    assert.equal(group.name,'Itens');
    assert.equal(group.folder.name,rootName);
    assert.equal(group.folder.folder,null);
    assert.equal(packs.get(ids[1]).folder,group);
    assert.deepEqual(ids.map(id=>packs.get(id).sort),[100000,200000]);
    assert(done);
    return group;
  };
  return {game,run,check,folders,packs,addFolder,addPack,changes,create};
}

test('recupera o compêndio solto e reaproveita a pasta só uma vez por mundo',async()=>{
  const w=world();
  await w.run();
  assert.equal(w.check().id,'old');
  assert.equal(w.folders.size,2);
  assert.deepEqual(w.changes,['update',...ids,'setting']);
  w.addPack({id:ids[0],folder:null});
  await w.run();
  assert.equal(w.packs.get(ids[0]).folder,null);
  assert.equal(w.changes.length,4);
});

test('preserva pastas de outros pacotes e pastas com filhos',async()=>{
  for(const withChild of [true,false]){
    const w=world();
    if(withChild) w.addFolder({id:'sub',parent:'old',name:'Outros'});
    else w.addPack({id:'outros.teste',folder:'old'});
    w.addFolder({id:'item',type:'Item',name:'Itens',parent:'root'});
    w.addFolder({id:'homonym',name:'Itens',parent:null});
    await w.run();
    assert(!['item','homonym','old'].includes(w.check().id));
    assert.equal(w.folders.get('old').name,'Itens Mágicos');
    assert(!w.changes.includes('delete'));
  }
});

test('reúne duas antigas pastas exclusivas sem deixar outra vazia',async()=>{
  const w=world();
  w.addFolder({id:'old2',name:'Itens Comuns',parent:'root'});
  w.addPack({id:ids[0],folder:'old2'});
  await w.run();
  w.check();
  assert.equal(w.folders.size,2);
  assert.equal(w.changes.filter(x=>x==='delete').length,1);
});

test('respeita a pasta do manifesto e ignora jogadores, segundo mestre ou conjunto incompleto',async()=>{
  const w=world();
  w.addFolder({id:'items',name:'Itens',parent:'root'});
  w.game.user.isGM=false;
  await w.run();
  w.game.user.isGM=true;
  w.game.users.activeGM={id:'outro'};
  await w.run();
  w.game.users.activeGM=w.game.user;
  w.packs.delete(ids[0]);
  await w.run();
  assert.equal(w.changes.length,0);
  w.addPack({id:ids[0],folder:null});
  await w.run();
  assert.equal(w.check().id,'items');
  assert.equal(w.folders.size,2);

  const fresh=world({folders:[{id:'root',name:rootName},{id:'i',name:'Itens',parent:'root'}],
    packs:ids.map((id,i)=>({id,folder:'i',sort:(i+1)*100000}))});
  await fresh.run();
  fresh.check();
  assert.deepEqual(fresh.changes,['setting']);
});

test('sem pastas preexistentes cria somente a raiz e Itens',async()=>{
  const w=world({folders:[],packs:ids.map(id=>({id}))});
  await w.run();
  w.check();
  assert.equal(w.folders.size,2);
});

test('uma falha não marca a migração como concluída',async()=>{
  const w=world();
  w.packs.get(ids[1]).configure=async()=>{throw new Error('interrupção');};
  await assert.rejects(w.run(),/interrupção/);
  assert(!w.changes.includes('setting'));
  w.addPack({id:ids[1],folder:'old'});
  await w.run();
  w.check();
});

test('o script do módulo registra e executa a migração nos hooks nativos',async()=>{
  const w=world({folders:[],packs:ids.map(id=>({id}))}), hooks=new Map();
  globalThis.game=w.game;
  w.game.settings.register=(mod,key,options)=>{
    assert.equal(mod,moduleID); assert.equal(key,'pastasItensV1');
    assert.deepEqual(options,{scope:'world',config:false,type:Boolean,default:false});
  };
  globalThis.Hooks={once:(key,fn)=>hooks.set(key,fn)};
  globalThis.foundry={utils:{getDocumentClass:type=>{assert.equal(type,'Folder');return {create:w.create};}}};
  try {
    await import('../scripts/pastas.mjs?teste');
    hooks.get('init')();
    await hooks.get('ready')();
    w.check();
  } finally {
    delete globalThis.game;
    delete globalThis.Hooks;
    delete globalThis.foundry;
  }
});

if(process.argv[2]) test('configuração local de compêndios sem modificar o mundo',async()=>{
  const data=JSON.parse(readFileSync(process.argv[2],'utf8'));
  const w=world(data);
  await w.run();
  w.check();
  for(const p of data.packs.filter(p=>!ids.includes(p.id))){
    assert.equal(w.packs.get(p.id).folder?.id??null,p.folder??null);
    assert.equal(w.packs.get(p.id).sort,p.sort??0);
  }
  assert.equal(w.folders.size,2);
});
