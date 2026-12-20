# Jogador Completão 5e

Complemento em português para o SRD 5.1, com as regras de 2014. Identificador original `jogador-completao-5e`.

## Estado do projeto

A versão 0.1.0-alpha.8 funciona sem outros módulos. Em **Jogador Completão 5e → Itens**, há dois compêndios. Itens Comuns tem 255 fichas e 40 pastas. Itens Mágicos tem 71 fichas e 11 pastas. Os outros sete compêndios estão vazios.

## Desenvolvimento

- `src/legacy` contém os arquivos originais da versão 0.0.4. O ZIP histórico não instala a versão nova.
- `src/<compêndio>/estrutura.json` define as pastas e associa cada ID à pasta nativa em `assignments`.
- `src/itens/adicionais.json` define as fichas que não existiam na versão antiga. Roldana e Polias está em Ferramentas → Outras Ferramentas.
- `images` inclui o [ícone da Rapieira](images/rapieira.webp), usado nos dois compêndios de itens.
- `src/migracao.json` registra as exceções por ID, incluindo imagens e textos em português a preservar.
- `src/conferencia-2014.json` relaciona os IDs às páginas impressas da edição brasileira. Preço e peso são do lote quando existe o campo `batch`. Omitir um campo indica que o livro não informa esse valor.
- `tools/phb2014.py` aplica as referências, os atributos mecânicos e a ordem das fichas. Os seis ícones de equipamento de 2024 são caminhos de arquivos do Foundry, sem dados de regras de 2024.
- `private` guarda modelos extraídos da instalação, documentos convertidos e comparacao.csv. Esses arquivos ficam fora do Git.
- `tools/build.cjs` grava pastas, itens e efeitos e relê os bancos.
- `dist/jogador-completao-5e` contém o módulo de teste. Tanto a compilação local quanto `--stage` exibem **! Jogador Completão 5e** para facilitar a busca na lista do Foundry. O identificador do módulo e as pastas dos compêndios permanecem iguais.

Com o Foundry fechado, use Python 3 e Node.js 24 na raiz do projeto. Para compilar sem substituir a instalação pela junção, use --stage em build.cjs e check.cjs. Use python tools/migrate.py --cached para reutilizar os modelos locais do SRD. Não troque os bancos em uso. O processo recusa sobrescrever bancos existentes.

```powershell
python tools/migrate.py
node tools/build.cjs
node tools/check.cjs
node tools/test-pastas.mjs
```

A migração usa os pacotes items e tradegoods de 2014 do dnd5e 6.1.2. A compilação pode aproveitar descrições locais em `private/textos-pt.json`, indexadas por ID do SRD. Se não houver tradução ou texto preservado para uma ficha, ela usa a descrição do SRD. Os textos ficam gravados nos próprios compêndios. Para caminhos alternativos, defina FOUNDRY_DATA para a pasta Data, FOUNDRY_APP para resources/app e FOUNDRY_LEVEL para a biblioteca classic-level.

## Decisões da migração

O relatório identifica 307 vínculos originais, 6 corrigidos, 12 adaptações e uma ficha nova. As colunas antigas de peso e preço reproduzem os números sem unidade do banco antigo. As colunas `origemPreco` e `origemPeso` identificam a fonte de cada valor atual.

Os valores numéricos da edição brasileira têm prioridade. Quando falta preço ou peso, o módulo usa o valor positivo da ficha correspondente no SRD 2014, com 0,5 kg por libra. Um traço na coluna de peso do livro é registrado como zero na referência e também permite usar o peso do SRD. Esse critério resultou em 0,05 kg para a Antitoxina e 0,03 kg para a Tinta. Sem valor aplicável nas duas fontes, a ficha mantém o dado local. Modelos adaptados não fornecem preços nem pesos para outros objetos.

Para o linho, vale a coluna de preço de 5 PO por m² na p. 157. A coluna de custo do sal traz 5 PP por 0,5 kg.

No relatório da alpha.4, “Atividade revista” marca qualquer alteração em `system.activities` desde a alpha.3. Das 27 fichas marcadas, cinco mudaram apenas o texto e 22 tiveram ajustes em configurações de uso.

O manifesto usa `packFolders` para a aba de compêndios. O Foundry conserva posições já salvas pelo mundo. Por isso, no primeiro acesso de um mestre ativo, `scripts/pastas.mjs` reúne os dois compêndios na pasta Itens. A configuração de mundo `pastasItensV1` registra a conclusão para preservar alterações manuais posteriores. Dentro dos compêndios, as categorias aparecem diretamente na raiz e há no máximo dois níveis de pastas.

A CA base define a ordem das armaduras, com desempate por custo. Dentro de cada pasta de Armas, a lista `src/ordem-armas.json` define a sequência dos tipos. As fichas de cada tipo seguem a média crescente do dano básico, sem modificadores e usando uma mão para as versáteis. A sequência dos identificadores desempata danos iguais. Os tipos servem apenas para ordenação.

Adaga, Azagaia, Lança, Machadinha, Martelo Leve e Tridente têm uma ficha de corpo a corpo e outra em Distância e arremesso, na mesma categoria de proficiência. A validação confere as cópias nos dois compêndios com as armas básicas do SRD 2014. Dardo e Rede são armas à distância. A Rede também aparece em Aventura e Exploração, fora da pasta Armas.

Os sacos de estrepes e de esferas consomem um saco por uso. Os virotes custam 5 PC por unidade. A Túnica usa a imagem do SRD. Os objetos de antecedentes, os dois jogos e o ataque de monge usam modelos aproximados. Os IDs repetidos pertencem a compêndios distintos. O nome da coleção Itens Mágicos não concede propriedades mágicas.

## Teste local

1. Use Foundry 14.371 e dnd5e 6.1.2 com regras de 2014 em um ambiente de teste isolado. A instalação anterior usa o mesmo identificador. Não sobreponha as duas pastas.
2. Instale só a pasta gerada em dist no diretório de módulos de teste. Ative apenas Jogador Completão 5e.
3. Confira os nove compêndios. A pasta Itens deve agrupar os dois compêndios de itens na aba, e cada um deve abrir diretamente nas categorias. Confira o ícone de Roldana e Polias, o custo de 1 PO e o peso de 2,5 kg. Documentos importados anteriormente são cópias independentes.
4. Em uma ficha de teste, confira ataques da Adaga e do Arco Curto, CA de armadura e escudo, vínculo da Algibeira com a Bolsa de Componentes, uso da Poção de Cura e efeitos de Antitoxina e Fogo Alquímico. Confira o dado do monge manualmente. Teste os dois sacos e a quantidade de munição antes e depois do consumo.

## Controle de versão

O `module.json` do Git mantém o título **Jogador Completão 5e**. Para preparar o ZIP, use `node tools/build.cjs --release` e `node tools/check.cjs --release`. Compacte o conteúdo de `dist/release-<versão>/jogador-completao-5e` com o manifesto na raiz. A compilação de publicação não inclui o prefixo de teste.

Faça commits locais durante o desenvolvimento. Envie versões ao GitHub apenas depois da validação no Foundry e da revisão dos arquivos que serão publicados. Mantenha o livro e o conteúdo de uso privado fora do repositório público. O histórico remoto cobre apenas as alterações enviadas.
