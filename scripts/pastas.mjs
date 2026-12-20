// O manifesto define a posição inicial. Mundos antigos podem ter gravado
// uma pasta explícita (até mesmo null), que o Foundry mantém ao atualizar.
const MODULE = 'jogador-completao-5e';
const DONE = 'pastasItensV1';
const ROOT = 'Jogador Completão 5e';
const PACKS = ['itens', 'itens-magicos'].map(name => MODULE+'.'+name);
const PREVIOUS = new Set(['Itens Comuns','Itens Mágicos']);
const parentID = f => f.folder?.id ?? f.folder ?? null;

export async function organize(game, createFolder) {
  if (!game.user?.isGM || (game.users.activeGM && game.users.activeGM.id !== game.user.id)) return;
  if (game.settings.get(MODULE, DONE)) return;
  const items = PACKS.map(id => game.packs.get(id));
  if (items.some(p => !p)) return;
  const folders = () => game.folders.filter(f => f.type === 'Compendium');
  const root = folders().find(f => f.name === ROOT && !parentID(f))
    ?? await createFolder({name:ROOT, type:'Compendium', sorting:'m'});
  if (!root) return;
  const old = [...new Set(items.map(p => p.folder).filter(f =>
    f && f.type === 'Compendium' && parentID(f) === root.id && PREVIOUS.has(f.name)))];
  const exclusive = f => !folders().some(child => parentID(child) === f.id)
    && !game.packs.some(p => !PACKS.includes(p.collection) && p.folder?.id === f.id);
  let group = folders().find(f => parentID(f) === root.id && f.name === 'Itens');
  if (!group) {
    // Reaproveitar a pasta anterior e o seu ID se só contiver estes compêndios.
    const reusable = old.find(exclusive);
    group = reusable ? await reusable.update({name:'Itens',sorting:'m'})
      : await createFolder({name:'Itens',type:'Compendium',sorting:'m',folder:root.id});
  }
  if (!group) return;
  for (const [i,p] of items.entries()) {
    const sort = (i+1)*100000;
    if (p.folder?.id !== group.id || p.sort !== sort) {
      await p.configure({folder:group.id,sort});
    }
  }
  if (items.some(p => p.folder?.id !== group.id)) throw new Error('O Foundry não confirmou a pasta Itens.');
  for (const f of old) {
    if (f.id !== group.id && PREVIOUS.has(f.name) && exclusive(f)
        && !game.packs.some(p => p.folder?.id === f.id)) {
      await f.delete({deleteSubfolders:false,deleteContents:false});
    }
  }
  await game.settings.set(MODULE,DONE,true);
}

if (globalThis.Hooks) {
  Hooks.once('init', () => {
    game.settings.register(MODULE,DONE,{scope:'world',config:false,type:Boolean,default:false});
  });
  Hooks.once('ready', async () => {
    try {
      await organize(game,data => foundry.utils.getDocumentClass('Folder').create(data));
    } catch (error) {
      console.error(MODULE,'Falha ao organizar os compêndios. Nova tentativa no próximo acesso do mestre.',error);
    }
  });
}
