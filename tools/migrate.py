"""Converter os dois bancos legados usando os modelos locais exportados pelo Node."""
import csv, json, os, re, subprocess, sys
from pathlib import Path
from copy import deepcopy
from phb2014 import apply_book, set_order, supplement_from_srd

root = Path(__file__).resolve().parents[1]
private = root/'private'
data = Path(os.getenv('FOUNDRY_DATA', Path.home()/'AppData/Local/FoundryVTT/Data'))
app = Path(os.getenv('FOUNDRY_APP', Path(os.environ['ProgramFiles'])/'Foundry Virtual Tabletop/resources/app'))

def read(file):
    return json.loads(file.read_text(encoding='utf-8-sig'))

if '--cached' not in sys.argv:
    subprocess.run(['node',str(root/'tools/export-srd.cjs')],check=True)
srd = read(private/'srd.json')
rules = read(root/'src/migracao.json')
module = read(root/'module.json')
rows, results, common = [], {}, {}

def image_exists(img):
    if img.startswith('icons/'):
        return (app/'public'/img).is_file()
    if img.startswith('modules/'+module['id']+'/'):
        return (root/img.split('/',2)[2]).is_file()
    return (data/img).is_file()

def link(m):
    key = m[1]
    if key=='oSxR3SoxoBpmFVgW':
        key='tY9vIgFoEj07m4vS'
    assert key in common, key
    return '@UUID[Compendium.'+module['id']+'.itens.Item.'+key+']'

def metric(item, legacy):
    key=item['_id']
    sys=item['system']
    # O primeiro compêndio contém as medidas revisadas inclusive para as cópias.
    kg=legacy['weight']
    if key=='ItDLj8swGVcK1GCE':
        kg*=legacy['quantity']  # o saco contém mil esferas
    if key=='jcHZp6P81Mk1GzoA':
        kg/=legacy['quantity']  # o peso legado era do conjunto de dez estacas
    sys['weight']=dict(value=kg,units='kg')

    def distance(field,keys):
        if field.get('units')!='ft':
            return
        field['units']='m'
        for k in keys:
            v=field.get(k)
            if v is None or v=='':
                continue
            meters=round(float(v)*0.3,6)
            field[k]=format(meters,'g') if isinstance(v,str) else meters

    rng=sys.get('range',{})
    distance(rng,['value','long','reach'])
    oldrange=legacy.get('range',{})
    if rng.get('units')=='m' and oldrange.get('units')=='m' and rng.get('value'):
        for k in ('value','long'):
            if rng.get(k) and oldrange.get(k):
                rng[k]=oldrange[k]
    if item['type']=='weapon' and sys['type']['value'] in ('simpleM','martialM'):
        rng['reach']=3 if 'rch' in sys.get('properties',[]) else 1.5
    for a in sys.get('activities',{}).values():
        distance(a['range'],['value','long','reach'])
        distance(a['target']['template'],['size','width','height'])

    if item['type']=='container':
        cap=sys['capacity']
        previous=legacy.get('capacity',{})
        liters={'CbR28HIr339Rpvz6':160,'NY2ES115zEPUU5IC':4,'UDoPiU6mlQqr9hC4':0.75,
                'jQrvbMLLEj8OLpp0':0.15,'knI0q1WPAUsnWsV9':0.5,'pfphzESn1NpWgrJg':12,
                'ywt6XoovxolWwRHW':2}
        if previous.get('type')=='items':
            sys['capacity']=dict(count=previous['value'])
        elif key in liters:
            sys['capacity']=dict(volume=dict(value=liters[key],units='liter'))
        elif cap.get('type')=='weight':
            value=cap['value']
            sys['capacity']=dict(weight=dict(value=value/2 if value else None,units='kg'))
    desc=sys['description']
    desc['value']=desc['value'].replace('1.000 e 1.800 libras','500 e 900 kg').replace(
        '100 libras até 350 libras','50 kg até 175 kg')

def convert(old,pack,structure):
    key = old['_id']
    rule = rules.get(key,{})
    source = old['flags']['core']['sourceId']
    template = srd[rule.get('srd',source.split('.')[-1])]
    item = deepcopy(template['item'])
    model = item['name']
    method = rule.get('metodo','original')
    sys = item['system']
    assert sys['source']['rules']=='2014'
    uuid = 'Compendium.'+module['id']+'.'+pack+'.Item.'+key
    item.update(_id=key,folder=structure['assignments'][key],name=old['name'],
                sort=old.get('sort',0),ownership={'default':0})
    item.pop('_stats',None)
    if rule.get('imagem'):
        item['img']=rule['imagem']
    elif image_exists(old['img']):
        item['img']=old['img']
    assert image_exists(item['img']),item['img']
    for effect in item['effects']:
        effect.pop('_stats',None)
        if effect.get('origin'):
            effect['origin']=uuid
        effect['name']={'qAc1etkfUQkCbmTM':'Coberto de fogo alquímico',
                        '86kZBSv4Zyis1RQm':'Antitoxina'}.get(effect['_id'],effect['name'])
    d=old['data']
    sys['quantity']=d['quantity']
    page=re.match(r'^(PHB|DMG)\D+(\d+(?:-\d+)?)',d['source'])
    sys['source']=dict(rules='2014',book=page[1] if page else '',page=page[2] if page else '',custom='')
    text=common[key]['data']['description']['value'] if rule.get('manterTexto') else (template.get('pt') or sys['description']['value'])
    note=''
    if method=='adaptado':
        sys['identifier']='jc5e-'+key.lower()
        note='Modelo adaptado. Conferir variante em jogo.'
        if model=='Trinket':
            sys.update(price=dict(value=0,denomination='gp'),weight=dict(value=0,units='lb'))
    elif model=='Trinket':
        text='<p>Objeto pessoal de pouco valor monetário.</p>'
    if key=='5W5yp35HwlICbMFU':
        sys['price']=dict(value=1,denomination='gp')
        text='<p>Baralho usado para jogar Três Dragões.</p>'
    elif key=='qoC2rJLZxOw5IYDd':
        text='<p>Tabuleiro e peças para jogar Xadrez de Dragão.</p>'
    elif key=='jjfWj3ylWfCTTi7R':
        sys['damage']['base'].update(number=1,denomination=4,custom=dict(enabled=False,formula=''))
        next(a for a in sys['activities'].values() if a['type']=='attack')['attack']['ability']=''
        text='<p>Ataque desarmado de monge. Com Artes Marciais, use Força ou Destreza. O dado inicial é 1d4. Ajuste para 1d6 no nível 5, 1d8 no nível 11 e 1d10 no nível 17.</p>'
        note='Conferir atributo e progressão manual. Sem bônus mágico automático.'
    elif key in ('ItDLj8swGVcK1GCE','5MGYAmmylhQGo7Hy'):
        sys.update(quantity=1,price=dict(value=1,denomination='gp'),weight=dict(value=2,units='lb'))
        note='Um saco completo, consumido de uma vez.'
    elif key=='WbZSPQtBPgfYqN8x':
        sys['price']=dict(value=5,denomination='cp')
        note='20 virotes por 1 PO. Preço unitário ajustado para 5 PC.'
    assert text,old['name']
    text_source='original PT' if rule.get('manterTexto') else 'SRD PT' if text==template.get('pt') else 'SRD' if text==sys['description']['value'] else 'adaptado'
    text=re.sub(r'<section[^>]*class="secret foundry-note"[^>]*>.*?</section>','',text,flags=re.S)
    text=re.sub(r'@Compendium\[(?:world|jogador-completao-5e)\.itens\.(\w+)\]',link,text)
    text=re.sub(r'@Compendium\[dnd5e\.items\.(\w+)\]',r'@UUID[Compendium.dnd5e.items.Item.\1]',text)
    text=re.sub(r'@UUID\[Compendium\.dnd-players-handbook\.[^\]]+\]\{([^}]+)\}',r'\1',text)
    sys['description']['value']=text
    metric(item,common[key]['data'])
    book=apply_book(item)
    price_source,weight_source=supplement_from_srd(item,book,template['item'],method)
    assert image_exists(item['img']),item['img']
    if book.get('note'):
        note=(note+' '+book['note']).strip()
    assert not re.search(r'@Compendium\[|dnd-players-handbook|Compendium\.world\.',json.dumps(item)),old['name']
    folders={x['_id']:x for x in structure['folders']}
    names=[]
    folder=item['folder']
    while folder:
        names.insert(0,folders[folder]['name'])
        folder=folders[folder]['folder']
    rows.append(dict(pack=pack,pasta=' / '.join(names),id=key,nome=item['name'],pagina=book['page'],antigo=old['type'],tipo=item['type'],
        origem=source,srd='Compendium.dnd5e.'+template['pack']+'.Item.'+template['item']['_id'],modelo=model,metodo=method,
        quantidadeAntiga=d['quantity'],quantidade=sys['quantity'],precoAntigo=d['price'],
        preco=str(sys['price']['value'])+' '+sys['price']['denomination'],pesoAntigo=d['weight'],
        peso=str(sys['weight']['value'])+' '+sys['weight']['units'],
        atividades=', '.join(a['type'] for a in sys.get('activities',{}).values()),efeitos=len(item['effects']),
        imagem='SRD 2024' if book.get('art') else 'arte do módulo' if rule.get('imagem') else 'original' if item['img']==old['img'] else 'SRD',
        texto=text_source,
        origemPreco=price_source,origemPeso=weight_source,
        precoSRD='' if method=='adaptado' else str(template['item']['system']['price']['value'])+' '+template['item']['system']['price']['denomination'],
        pesoSRD='' if method=='adaptado' else str(template['item']['system']['weight']['value'])+' '+template['item']['system']['weight']['units'],
        alcanceAntigo=json.dumps(d.get('range') or {},ensure_ascii=False),
        alcanceNovo=json.dumps(sys.get('range') or {},ensure_ascii=False),
        mesmoID='' if pack=='itens' else 'dados iguais' if common[key]['data']==d else 'dados diferentes',nota=note))
    return item

def add_item(item_id, spec, pack, structure):
    source=srd[spec['srd']]
    item=deepcopy(source['item'])
    system=item['system']
    assert system['source']['rules']=='2014' and not item['effects']
    item.pop('_stats',None)
    item.update(_id=item_id,folder=structure['assignments'][item_id],
                sort=0,img=spec['img'],ownership={'default':0})
    assert image_exists(item['img'])
    system['description']['value']=spec['description']
    system['description']['chat']=''
    book=apply_book(item)
    price_source,weight_source=supplement_from_srd(item,book,source['item'],'novo')
    folder=item['folder']
    folders={f['_id']:f for f in structure['folders']}
    path=[]
    while folder:
        path.insert(0,folders[folder]['name'])
        folder=folders[folder]['folder']
    rows.append(dict(pack=pack,pasta=' / '.join(path),id=item_id,nome=item['name'],
        pagina=book['page'],tipo=item['type'],srd='Compendium.dnd5e.'+source['pack']+'.Item.'+spec['srd'],
        modelo=source['item']['name'],metodo='novo',quantidade=system['quantity'],
        preco=book['cost'],peso=str(book['kg'])+' kg',origemPreco=price_source,origemPeso=weight_source,
        atividades=', '.join(a['type'] for a in system['activities'].values()),
        efeitos=0,imagem='SRD',texto='local',nota=book.get('note','')))
    return item

for pack in module['packs']:
    name=pack['name']
    if name not in ('itens','itens-magicos'):
        continue
    file=root/'src/legacy'/(Path(pack['path']).name+'.db')
    old=[v for v in map(json.loads,file.read_text(encoding='utf-8-sig').splitlines()) if v['name']!='#[CF_tempEntity]']
    if name=='itens':
        common={v['_id']:v for v in old}
    structure=read(root/'src'/name/'estrutura.json')
    extra_file=root/'src'/name/'adicionais.json'
    extra=read(extra_file) if extra_file.exists() else {}
    assert len(old)==(254 if name=='itens' else 71)
    assert len(old)+len(extra)==len(structure['assignments'])
    results[name]=[convert(v,name,structure) for v in old]
    results[name].extend(add_item(key,spec,name,structure) for key,spec in extra.items())
    set_order(results[name],structure)
assert len(rows)==326
for name,items in results.items():
    (private/(name+'.json')).write_text(json.dumps(items,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
with (private/'comparacao.csv').open('w',encoding='utf-8-sig',newline='') as file:
    writer=csv.DictWriter(file,fieldnames=rows[0],delimiter=';')
    writer.writeheader()
    writer.writerows(rows)
print('Documentos migrados:',len(rows))
