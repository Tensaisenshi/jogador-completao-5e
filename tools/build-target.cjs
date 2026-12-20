const assert = require('node:assert/strict');
const path = require('node:path');
const source = require('../module.json');

// O manifesto do Git é o de publicação. Só o título da cópia local recebe o prefixo.
function buildTarget(args = process.argv.slice(2)) {
  const stage = args.includes('--stage');
  const release = args.includes('--release');
  assert(args.every(arg => ['--stage','--release'].includes(arg)), 'Opção de compilação desconhecida.');
  assert(!(stage && release), 'Escolha --stage para testar ou --release para publicar.');
  assert.equal(source.title, 'Jogador Completão 5e', 'Mantenha o título oficial no module.json do Git.');
  const manifest = release ? source : {...source, title:'! '+source.title};
  const dir = release ? 'release-'+source.version : stage ? 'staging-'+source.version : '';
  return {manifest, out:path.join(__dirname,'..','dist',dir,source.id)};
}

module.exports = buildTarget;
