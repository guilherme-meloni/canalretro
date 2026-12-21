/**
 * Preenche os títulos reais dos episódios (media.titulo) usando a API do TMDB.
 * Script standalone — não roda como parte do servidor, é só CLI manual.
 *
 * Jeito fácil: usa o tmdb-titulos.sh (busca, mostra prévia, pede confirmação
 * e já aplica):
 *
 *   ./tmdb-titulos.sh grandefamilia "A Grande Família"
 *
 * Precisa de um arquivo .env na raiz do projeto com:
 *   TMDB_API_KEY=sua_chave_aqui
 *
 * Pega sua chave grátis em: https://www.themoviedb.org/settings/api
 *
 * Uso manual direto (sem o .sh), em 2 passos:
 *
 *   1) Buscar o ID da série:
 *      npx ts-node src/scripts/tmdb-fill-titles.ts --buscar "A Grande Família"
 *
 *   2) Aplicar (depois de confirmar visualmente qual resultado é o certo):
 *      npx ts-node src/scripts/tmdb-fill-titles.ts --slug grandefamilia --tmdb-id 12345 [--dry-run] [--lang pt-BR]
 */

import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

// Carrega .env manualmente (sem depender do pacote dotenv) — procura na raiz
// do projeto, um nível acima de src/scripts/.
const envPath = path.join(__dirname, '../../.env');
if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, 'utf-8').split('\n').forEach(line => {
        const match = line.match(/^\s*([^#=\s]+)\s*=\s*(.*)\s*$/);
        if (match) process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
    });
}

const dbPath = process.env.CANALRETRO_DB_PATH || path.join(__dirname, '../../data/canalretro.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

const TMDB_API_KEY = process.env.TMDB_API_KEY;
const TMDB_BASE = 'https://api.themoviedb.org/3';

function printUsageAndExit(): never {
    console.log(`
Uso:
  Buscar o ID da série no TMDB (não grava nada, só mostra opções):
    TMDB_API_KEY=sua_chave npx ts-node src/scripts/tmdb-fill-titles.ts --buscar "nome da série"

  Aplicar os nomes dos episódios no banco (depois de confirmar o ID certo):
    TMDB_API_KEY=sua_chave npx ts-node src/scripts/tmdb-fill-titles.ts --slug <slug_do_config> --tmdb-id <ID> [--dry-run] [--lang pt-BR]
`);
    process.exit(1);
}

async function buscarESelecionar(query: string): Promise<{ id: number, nome: string } | null> {
    const url = `${TMDB_BASE}/search/tv?api_key=${TMDB_API_KEY}&language=pt-BR&query=${encodeURIComponent(query)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`TMDB search falhou: ${res.status} ${await res.text()}`);
    const data = await res.json() as any;

    if (!data.results || data.results.length === 0) return null;

    const top = data.results[0];
    return { id: top.id, nome: top.name };
}

async function modoAuto(query: string, slug: string, lang: string) {
    const encontrada = await buscarESelecionar(query);
    if (!encontrada) {
        console.log(`Nenhum resultado encontrado no TMDB para "${query}".`);
        return;
    }

    // Linha "TMDB_ID=" é lida pelo tmdb-titulos.sh — não remova/reformate.
    console.log(`TMDB_ID=${encontrada.id}`);
    console.log(`\nEncontrado: ${encontrada.nome} (TMDB ID ${encontrada.id})`);
    console.log(`\nPrévia das mudanças pro slug "${slug}":\n`);

    await aplicarNomes(slug, encontrada.id, lang, true); // dry-run — o .sh decide se aplica de verdade
}

async function buscarSerie(query: string) {
    const url = `${TMDB_BASE}/search/tv?api_key=${TMDB_API_KEY}&language=pt-BR&query=${encodeURIComponent(query)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`TMDB search falhou: ${res.status} ${await res.text()}`);
    const data = await res.json() as any;

    if (!data.results || data.results.length === 0) {
        console.log('Nenhum resultado encontrado. Tenta o nome original (em inglês), às vezes casa melhor.');
        return;
    }

    console.log(`\nResultados para "${query}":\n`);
    data.results.slice(0, 8).forEach((r: any) => {
        const ano = r.first_air_date ? ` (${r.first_air_date.slice(0, 4)})` : '';
        console.log(`  ID ${r.id}  —  ${r.name}${ano}`);
        if (r.overview) {
            const resumo = r.overview.length > 100 ? r.overview.slice(0, 100) + '...' : r.overview;
            console.log(`         ${resumo}`);
        }
    });
    console.log(`\nAchou a série certa? Roda de novo com:\n  --slug <slug_do_config> --tmdb-id <ID>`);
}

async function aplicarNomes(slug: string, tmdbId: number, lang: string, dryRun: boolean) {
    const temporadas = db.prepare("SELECT DISTINCT temporada FROM media WHERE slug_serie = ? ORDER BY temporada").all(slug) as { temporada: number }[];

    if (temporadas.length === 0) {
        console.log(`Nenhum episódio encontrado no banco para o slug "${slug}". Confirma se esse slug existe no canal.config.json e se o scan já rodou pra essa série.`);
        return;
    }

    let totalAtualizados = 0;
    let totalSemCorrespondencia = 0;

    for (const { temporada } of temporadas) {
        const url = `${TMDB_BASE}/tv/${tmdbId}/season/${temporada}?api_key=${TMDB_API_KEY}&language=${lang}`;
        const res = await fetch(url);
        if (!res.ok) {
            console.warn(`  Temporada ${temporada}: TMDB retornou ${res.status} — pulando essa temporada.`);
            continue;
        }
        const data = await res.json() as any;

        const episodiosTmdb = new Map<number, string>();
        (data.episodes || []).forEach((ep: any) => {
            if (ep.name) episodiosTmdb.set(ep.episode_number, ep.name);
        });

        const episodiosLocais = db.prepare("SELECT id, episodio, titulo FROM media WHERE slug_serie = ? AND temporada = ?").all(slug, temporada) as any[];

        for (const ep of episodiosLocais) {
            const nomeTmdb = episodiosTmdb.get(ep.episodio);
            if (!nomeTmdb) {
                totalSemCorrespondencia++;
                console.log(`  T${temporada}E${ep.episodio}: sem correspondência no TMDB (mantém "${ep.titulo}")`);
                continue;
            }

            console.log(`  T${temporada}E${ep.episodio}: "${ep.titulo}" -> "${nomeTmdb}"`);
            if (!dryRun) {
                db.prepare("UPDATE media SET titulo = ? WHERE id = ?").run(nomeTmdb, ep.id);
            }
            totalAtualizados++;
        }
    }

    console.log(`\n${dryRun ? '[dry-run] ' : ''}Concluído: ${totalAtualizados} título(s) ${dryRun ? 'seriam atualizados' : 'atualizados'}, ${totalSemCorrespondencia} sem correspondência no TMDB.`);
}

async function main() {
    if (!TMDB_API_KEY) {
        console.error('Defina a variável de ambiente TMDB_API_KEY antes de rodar (ex: TMDB_API_KEY=xxxx npx ts-node ...).');
        process.exit(1);
    }

    const args = process.argv.slice(2);

    if (args.includes('--auto')) {
        const query = args[args.indexOf('--auto') + 1];
        const slugIdx = args.indexOf('--slug');
        if (!query || slugIdx === -1) printUsageAndExit();
        const langIdx = args.indexOf('--lang');
        const lang = langIdx !== -1 ? args[langIdx + 1]! : 'pt-BR';
        await modoAuto(query, args[slugIdx + 1]!, lang);
        return;
    }

    if (args.includes('--buscar')) {
        const query = args[args.indexOf('--buscar') + 1];
        if (!query) printUsageAndExit();
        await buscarSerie(query);
        return;
    }

    const slugIdx = args.indexOf('--slug');
    const idIdx = args.indexOf('--tmdb-id');
    if (slugIdx === -1 || idIdx === -1) printUsageAndExit();

    const slug = args[slugIdx + 1];
    const tmdbId = parseInt(args[idIdx + 1] ?? '', 10);
    const dryRun = args.includes('--dry-run');
    const langIdx = args.indexOf('--lang');
    const lang = langIdx !== -1 ? args[langIdx + 1]! : 'pt-BR';

    if (!slug || isNaN(tmdbId)) printUsageAndExit();

    await aplicarNomes(slug, tmdbId, lang, dryRun);
    db.close();
}

main().catch(err => {
    console.error('Erro:', err);
    process.exit(1);
});
