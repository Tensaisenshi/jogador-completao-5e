"""Conferência com as páginas impressas do Livro do Jogador brasileiro de 2014."""
import json
import unicodedata
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / 'src'
REFERENCE = json.loads((SRC/'conferencia-2014.json').read_text(encoding='utf8'))
GROUPS = json.loads((SRC/'ordem-armas.json').read_text(encoding='utf8'))
WEAPON_ORDER = {}
for index, group in enumerate(GROUPS):
    for tie, identifier in enumerate(group['itens']):
        if identifier in WEAPON_ORDER:
            raise ValueError(f'Arma em dois grupos de ordenação: {identifier}')
        WEAPON_ORDER[identifier] = (index, tie)

# Empates de CA seguem a ordem impressa. Para dano, usa-se o dado básico,
# sem modificadores, dano condicional adicional ou empunhadura versátil.
def average(formula):
    if formula in ('-', ''):
        return 0
    if 'd' not in formula:
        return float(formula)
    n, die = map(int,formula.split('d'))
    return n*(die+1)/2

def first_activity(s, kind):
    return next(a for a in s['activities'].values() if a['type']==kind)

def damage_mean(item):
    s=item['system']
    ref=REFERENCE[item['_id']]
    if 'weapon' in ref:
        return average(ref['damage'])
    if ref['page']=='195':
        return 1
    if ref['page']=='108–109':
        return 2.5
    for a in s.get('activities',{}).values():
        parts=a.get('damage',{}).get('parts',[])
        if not parts:
            continue
        p=parts[0]
        if p.get('number') and p.get('denomination'):
            return p['number']*(p['denomination']+1)/2
        if p.get('custom',{}).get('enabled') and p['custom']['formula'].isdigit():
            return int(p['custom']['formula'])
    return 0

def set_order(items,structure):
    folders={f['_id']:f for f in structure['folders']}
    for f in folders.values():
        parent=folders.get(f['folder'],{}).get('name')
        if parent not in ('Armas','Armaduras e Escudos'):
            continue
        def order(x):
            if parent=='Armaduras e Escudos':
                name=''.join(c for c in unicodedata.normalize('NFD',x['name'].casefold()) if not unicodedata.combining(c))
                return x['system']['armor']['value'],x['system']['price']['value'],name
            # O tipo define o grupo dentro da pasta. A lista desempata danos iguais.
            group,tie=WEAPON_ORDER[x['system']['identifier']]
            return group,damage_mean(x),tie,x['_id']
        entries=sorted((x for x in items if x['folder']==f['_id']),key=order)
        for n,item in enumerate(entries,1):
            item['sort']=n*100000

def weapon(s,r):
    assert s['type']['value']==r['weapon']
    assert set(s['properties'])==set(r['properties'])
    base=s['damage']['base']
    assert base['types']==([r['damageType']] if r['damageType'] else [])
    if 'd' in r['damage']:
        assert f"{base['number']}d{base['denomination']}"==r['damage']
    elif r['damage']=='1':
        assert base['bonus']=='1'
    else:
        assert not base.get('number') and not base.get('bonus')
    if 'versatile' in r:
        n,die=map(int,r['versatile'].split('d'))
        s['damage']['versatile'].update(number=n,denomination=die,types=[r['damageType']])
    if 'range' in r:
        short,long=r['range']
        s['range'].update(value=short,long=long,units='m')
    melee=r['weapon'].endswith('M')
    if melee:
        s['range']['reach']=3 if 'rch' in r['properties'] else 1.5
    a=first_activity(s,'attack')
    distance=s['range']['value'] or s['range']['reach']
    a['range'].update(value=format(distance,'g'),units='m')
    if s['identifier']=='net':
        s['armor']['value']=10
        s['hp'].update(value=5,max=5,conditions='Somente dano cortante para romper a rede.')

def supplement_from_srd(item, reference, model, method):
    """Completar cada campo separadamente, sem usar valores de modelos genéricos."""
    price_source='PHB' if 'cost' in reference else 'local'
    weight_source='PHB' if 'kg' in reference else 'local'
    if method=='adaptado':
        return price_source,weight_source
    source=model['system']
    assert source['source']['rules']=='2014'
    target=item['system']
    price=source.get('price') or {}
    weight=source.get('weight') or {}
    if 'cost' not in reference and (price.get('value') or 0)>0:
        target['price']=dict(value=price['value'],denomination=price['denomination'])
        price_source='SRD 2014'
    # Zero na tabela do livro representa um traço, sem peso numérico.
    # A edição brasileira usa 0,5 kg por libra. Os dados do SRD são unitários.
    if not reference.get('kg') and (weight.get('value') or 0)>0:
        factor={'lb':0.5,'kg':1}[weight['units']]
        target['weight']=dict(value=round(weight['value']*factor,6),units='kg')
        weight_source='SRD 2014'
    return price_source,weight_source

def apply_book(item):
    key=item['_id']
    r=REFERENCE[key]
    s=item['system']
    tag=s['identifier']
    item['name']=r['name']
    if r.get('art'):
        item['img']=r['art']['path']
    if tag!='flask':
        s['source'].update(book='PHB',page=r['page'],rules='2014')
    else:
        s['source'].update(book='',page='',custom='SRD 5.1 · variante de 500 ml')
    # O livro precifica lotes. O Foundry multiplica cada campo por quantidade.
    n=r.get('batch',1)
    if 'cost' in r:
        val,unit=r['cost'][:-2],r['cost'][-2:]
        s['quantity']=n
        if n>1 and tag=='iron-spike':
            s['price']=dict(value=1,denomination='sp')
        elif n>1:
            s['price']=dict(value=round(float(val)*{'gp':100,'sp':10,'cp':1}[unit]/n,6),denomination='cp')
        else:
            s['price']=dict(value=int(val),denomination=unit)
    if 'kg' in r:
        s['weight']=dict(value=r['kg']/n,units='kg')
    if 'armor' in r:
        assert s['type']['value']==r['armor']
        s['armor'].update(value=r['ac'],dex={'heavy':0,'medium':2}.get(r['armor']))
        s['strength']=r['strength'] or None
        assert ('stealthDisadvantage' in s['properties'])==r['stealth']
    if 'weapon' in r:
        weapon(s,r)
    if r['page']=='108–109':
        item['name']='Ataque Desarmado (Monge)'
    if tag in ('vial','flask'):
        item['name']='Frasco (150 ml)' if tag=='vial' else 'Frasco (500 ml)'
    if tag=='trinket':
        item['name']='Bugiganga'
    if tag=='scale-mail':
        item['name']='Lórica de Escamas'
    if tag=='cooks-utensils':
        item['name']='Utensílios de Cozinheiro'
    if tag=='pole':
        item['name']='Baliza (3 m)'
    if tag=='antitoxin':
        item['name']='Antitoxina (frasco)'
    if tag=='acid-vial':
        s['damage']['base']['bonus']=''
        s['uses'].update(max='1',autoDestroy=True)
        a=first_activity(s,'attack')
        a['damage']['parts'][0]['bonus']=''
        a['consumption']['targets']=[dict(type='itemUses',target='',value='1',scaling={})]
    if tag in ('acid-vial','flask-of-holy-water','oil-flask','alchemists-fire'):
        a=first_activity(s,'attack')
        a['range'].update(value='6',units='m')
        a['description']['chatFlavor']='Arremesso de arma improvisada'
        if tag!='alchemists-fire':
            a['range']['special']='Também pode ser derramado a até 1,5 m.'
        if tag=='flask-of-holy-water':
            a['activation']['condition']='Apenas contra ínferos ou mortos-vivos.'
        if tag=='oil-flask':
            a['activation']['condition']='Os 5 pontos adicionais dependem de dano ígneo antes de o óleo secar.'
        if tag=='alchemists-fire':
            item['effects'][0]['description']='<p>No início de cada turno, sofra [[/damage 1d4 fire]]. Uma ação e um teste de [[/check dex 10]] bem-sucedido apagam as chamas.</p>'
    if tag=='antitoxin':
        item['effects'][0]['description']='<p>Vantagem em salvaguardas contra veneno por 1 hora. Não se aplica a constructos nem a mortos-vivos.</p>'
    if tag in ('ball-bearings','caltrops','hunting-trap','basic-poison'):
        a=first_activity(s,'save')
        a['damage']['onSave']='none'
        if tag=='hunting-trap':
            follow=first_activity(s,'damage')
            follow['damage']['parts'][0]['types']=['piercing']
            follow['consumption']['targets']=[]
            follow['name']='Falha ao escapar (Força CD 13)'
    if tag in ('chain-10-feet','lock','portable-ram','hempen-rope-50-ft','silk-rope-50-ft'):
        a=first_activity(s,'check')
        a['consumption']['targets']=[]
        if tag in ('chain-10-feet','lock'):
            lock=tag=='lock'
            a['check'].update(ability='dex' if lock else 'str',associated=['thief'] if lock else [],
                              dc=dict(calculation='',formula='15' if lock else '20'))
            a['name']='Abrir com ferramentas de ladrão' if lock else 'Romper a corrente'
            # O livro pede um teste de atributo, não uma salvaguarda.
            s['activities']={a['_id']:a}
        if tag=='portable-ram':
            a['check'].update(ability='str',bonus='4')
    if tag=='lamp':
        first_activity(s,'utility')['target']['template']['size']='18'
    # Capacidades simultâneas de volume e peso, conforme a tabela da p. 153.
    capacity={'pouch':(6,3),'bucket':(12,None),'barrel':(160,None),'chest':(360,150),
              'tankard':(.5,None),'basket':(60,20),'vial':(.15,None),'glass-bottle':(.75,None),
              'jug':(4,None),'backpack':(30,15),'iron-pot':(4,None),'sack':(30,15)}
    if tag in capacity:
        liters,kg=capacity[tag]
        s['capacity']=dict(volume=dict(value=liters,units='liter'))
        if kg is not None:
            s['capacity']['weight']=dict(value=kg,units='kg')
    clean={'bucket':'Capacidade de 12 litros de líquido ou 0,012 m³ de sólidos.',
           'barrel':'Capacidade de 160 litros de líquido ou 0,16 m³ de sólidos.',
           'jug':'O jarro ou ânfora comporta 4 litros de líquido.',
           'sack':'Uma saca comporta 30 litros ou 15 kg de equipamento.',
           'vial':'Frasco pequeno com capacidade para 150 ml de líquido.'}
    if tag in clean:
        s['description']['value']='<p>'+clean[tag]+'</p>'
    if tag in ('potion-of-healing','waterskin'):
        for a in s['activities'].values():
            if a.get('name')=='Drink':
                a['name']='Beber'
    if tag=='spear':
        s['description']['value']=s['description']['value'].replace('lanã','lança').replace('groças','grossas')
    if 'armor' in r:
        s['description']['value']=s['description']['value'].replace('subtituem','substituem').replace('pesda','pesada').replace('materiáis','materiais')
    return r
