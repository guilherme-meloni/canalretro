const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const envDir = process.env.CANALRETRO_DEV_HOME || path.join(root, '.dev-v6');
const sourcePath = path.resolve(process.env.CANALRETRO_LEGACY_CONFIG || path.join(root, 'canal.config.json'));
const targetPath = path.join(envDir, 'canal.config.json');
const libraryRoot = path.resolve(process.env.CANALRETRO_LIBRARY_ROOT || '/nas/midia');
function permitted(value) {
    if (!value || typeof value !== 'string') return false;
    const resolved = path.resolve(value); const relative = path.relative(libraryRoot,resolved);
    return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}
if (!fs.existsSync(targetPath)) throw new Error('Ambiente .dev-v6 ausente; não execute setup automaticamente.');
const source = JSON.parse(fs.readFileSync(sourcePath,'utf8'));
const target = JSON.parse(fs.readFileSync(targetPath,'utf8'));
const series = {};
for (const [slug,item] of Object.entries(source.series || {})) {
    if (!permitted(item.pasta)) throw new Error(`Biblioteca fora da raiz autorizada: ${slug}`);
    series[slug] = { slug: item.slug || slug, nome: item.nome || slug, pasta: item.pasta, faixas: Array.isArray(item.faixas)?item.faixas:[], ...(Number.isInteger(item.tmdb_id)?{tmdb_id:item.tmdb_id}:{}) };
}
const bumpers = {};
for (const [slug,item] of Object.entries(source.bumpers || {})) {
    if (!permitted(item.pasta)) throw new Error(`Biblioteca fora da raiz autorizada: bumper:${slug}`);
    bumpers[slug] = { pasta:item.pasta,faixas:Array.isArray(item.faixas)?item.faixas:[],...(item.peso_serie?{peso_serie:item.peso_serie}:{}) };
}
const movies = source.filmes && permitted(source.filmes.pasta) ? {pasta:source.filmes.pasta,faixas:source.filmes.faixas||[]} : target.filmes;
if (!movies) throw new Error('Nenhuma biblioteca de filmes autorizada no config fonte.');
const calls = permitted(source.chamadas_path) ? source.chamadas_path : target.chamadas_path;
const next = {...target,faixas:source.faixas||target.faixas,series,filmes:movies,bumpers,chamadas_path:calls};
// The development authentication hash remains local and is never copied from the source.
if (!target.admin_password_hash) next.admin_password_hash='';
const temp = `${targetPath}.tmp-${process.pid}`;
fs.writeFileSync(temp,JSON.stringify(next,null,2),{mode:0o600,flag:'wx'});
fs.renameSync(temp,targetPath);
console.log(`Bibliotecas autorizadas importadas para o ambiente isolado: ${Object.keys(series).length} séries; autenticação não copiada.`);
