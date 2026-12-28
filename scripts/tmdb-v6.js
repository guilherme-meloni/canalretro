const path=require('node:path');
const fs=require('node:fs');
require('ts-node/register');
const root=path.resolve(__dirname,'..');
const envDir=process.env.CANALRETRO_DEV_HOME||path.join(root,'.dev-v6');
process.env.CANALRETRO_DB_PATH||=path.join(envDir,'data/canalretro.db');
process.env.CANALRETRO_CONFIG_PATH||=path.join(envDir,'canal.config.json');
const args=process.argv.slice(2);const command=args[0];
function json(value){process.stdout.write(`${JSON.stringify(value,null,2)}\n`);}
async function main(){
    await require(path.join(root,'src/init-db.ts')).initDb();
    const Database=require('better-sqlite3');const db=new Database(process.env.CANALRETRO_DB_PATH);db.pragma('foreign_keys=ON');
    const config=JSON.parse(fs.readFileSync(process.env.CANALRETRO_CONFIG_PATH,'utf8'));
    const {TmdbService,EpisodeMatcher,normalizeTitle}=require(path.join(root,'src/services/tmdb-service.ts'));
    const {EpisodeReviewService}=require(path.join(root,'src/services/episode-review.ts'));
    const service=new TmdbService(db);const review=new EpisodeReviewService(db);
    try{
        if(command==='search'){const slug=args[1];const extra=args.slice(2).filter(item=>!item.startsWith('--'));const queries=[...(slug&&config.series[slug]?[config.series[slug].nome,config.series[slug].slug]:[]),...extra];if(!queries.length)throw Error('usage: tmdb:dev search <slug> [name in original language]');json({credentialConfigured:service.hasCredential(),results:await service.searchSeries(queries)});return;}
        if(command==='link'){const slug=args[1],id=Number(args[2]);if(!config.series[slug]||!Number.isInteger(id))throw Error('usage: tmdb:dev link <slug> <tmdb-id>');json({series:await service.linkSeries(slug,id)});return;}
        if(command==='refresh'){const slug=args[1];if(!config.series[slug])throw Error('unknown series slug');json(await service.refreshSeries(slug));return;}
        if(command==='preview'){const slug=args[1];if(!config.series[slug])throw Error('usage: tmdb:dev preview <slug> [--dry-run]');const dry=args.includes('--dry-run');const proposals=dry?new EpisodeMatcher(db).preview(slug,5000):review.preview(slug,5000);json({slug,total:proposals.length,stored:!dry,proposals});return;}
        if(command==='approve'){const id=Number(args[1]);const flags=args.find(item=>item.startsWith('--apply='));const apply=flags?flags.slice(8).split(','):[];review.approve(id,apply);json({approved:true,id,applied:apply});return;}
        if(command==='reject'){const id=Number(args[1]);review.reject(id);json({rejected:true,id});return;}
        if(command==='associate'){const mediaId=Number(args[1]),episodeIds=(args[2]||'').split(',').filter(Boolean).map(Number),segments=(args[3]||'').split(',').filter(Boolean);json({candidateIds:review.manualAssociate(mediaId,episodeIds,segments)});return;}
        if(command==='shift'){const slug=args[1],amount=Number(args[2]),season=args[3]===undefined?undefined:Number(args[3]);json({changed:review.shift(slug,amount,season)});return;}
        if(command==='season'){const slug=args[1],from=args[2]==='*'?null:Number(args[2]),to=Number(args[3]);json({changed:review.setSeason(slug,from,to)});return;}
        if(command==='order'){const slug=args[1],name=args[2],ids=(args[3]||'').split(',').filter(Boolean).map(Number),startIndex=Number(args[4]||0);review.setOrder(slug,name,ids,startIndex);json({saved:true});return;}
        if(command==='undo'){review.undoHistory(Number(args[1]));json({undone:true});return;}
        if(command==='report'){
            const perSeries={};for(const slug of Object.keys(config.series)){
                const media=db.prepare('SELECT id,titulo,temporada,episodio,caminho_arquivo FROM media WHERE slug_serie=? ORDER BY id').all(slug);
                const matches=db.prepare('SELECT status,COUNT(*) n FROM episode_match_candidates c JOIN media m ON m.id=c.media_id WHERE m.slug_serie=? GROUP BY status').all(slug);
                const catalogLink=db.prepare('SELECT tmdb_series_id FROM tmdb_series_links WHERE slug_serie=?').get(slug);
                const catalogCount=catalogLink?db.prepare('SELECT COUNT(*) n FROM tmdb_episode_catalog WHERE tmdb_series_id=?').get(catalogLink.tmdb_series_id).n:0;
                const missing=media.filter(row=>!row.titulo||/^epis[oó]dio(?:\s+\d+)?$/i.test(row.titulo));
                const suspect=media.filter(row=>{const base=path.basename(row.caminho_arquivo,path.extname(row.caminho_arquivo));return normalizeTitle(row.titulo)===normalizeTitle(base)||/\bS\d{1,2}E\d{1,3}|E\d{1,3}S\d{1,2}|DVDRip|WEB.?DL|720p|1080p/i.test(row.titulo)||/^epis[oó]dio\s+\d+$/i.test(row.titulo);});
                const grouped=media.filter(row=>/(?:\d{1,2}E\d{1,2}(?:E\d{1,2})+|S\d{1,2}E\d{1,3}\s*[-+&]\s*E?\d{1,3})/i.test(path.basename(row.caminho_arquivo)));
                const reversed=media.filter(row=>/\bE\d{1,3}[._-]?S\d{1,2}\b/i.test(path.basename(row.caminho_arquivo)));
                perSeries[slug]={files:media.length,currentTitles:media.length-missing.length,missingTitles:missing.length,potentiallyIncorrectTitles:suspect.length,
                    tmdbLinked:Boolean(catalogLink),catalogEpisodes:catalogCount,matchStatuses:Object.fromEntries(matches.map(row=>[row.status,row.n])),
                    groupedEpisodeFiles:grouped.length,reversedProductionOrderFiles:reversed.length,
                    examples:suspect.slice(0,5).map(row=>({file:path.basename(row.caminho_arquivo),currentTitle:row.titulo,season:row.temporada,episode:row.episodio,reason:'filename-shaped/technical placeholder; not verified against TMDB'}))};
            }
            json({credentialConfigured:service.hasCredential(),remoteCatalogAvailable:Object.values(perSeries).some(row=>row.catalogEpisodes>0),series:perSeries});return;
        }
        throw Error('commands: search, link, refresh, preview, report, approve, reject, associate, shift, season, order, undo');
    }finally{db.close();}
}
main().catch(error=>{console.error(error instanceof Error?error.message:'TMDB command failed');process.exitCode=1;});
