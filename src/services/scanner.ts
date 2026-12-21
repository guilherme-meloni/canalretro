import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import ffmpeg from 'fluent-ffmpeg';
import { CanalConfig, SerieConfig, BumperConfig, FilmeCatalogoConfig } from '../types';

const dbPath = process.env.CANALRETRO_DB_PATH || path.join(__dirname, '../../data/canalretro.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

export async function getFileDuration(filePath: string): Promise<number> {
    return new Promise((resolve, reject) => {
        ffmpeg.ffprobe(filePath, (err, metadata) => {
            if (err) return reject(err);
            resolve(metadata.format.duration || 0);
        });
    });
}

export async function scanMedia(config: CanalConfig) {
    console.log('Starting media scan...');

    // Scan Series
    for (const [slug, serie] of Object.entries(config.series)) {
        await scanSerie(slug, serie);
    }

    // Scan Filmes
    if (config.filmes) {
        await scanFilmes(config.filmes);
    }

    // Scan Bumpers
    for (const [slug, bumper] of Object.entries(config.bumpers)) {
        await scanBumper(slug, bumper);
    }

    // Scan Chamadas
    if (fs.existsSync(config.chamadas_path)) {
        await scanChamadas(config.chamadas_path);
    }

    console.log('Media scan completed.');
}

async function scanSerie(slug: string, config: SerieConfig) {
    if (!fs.existsSync(config.pasta)) {
        console.warn(`Path for serie ${slug} not found: ${config.pasta}`);
        return;
    }

    const files = getAllFiles(config.pasta);
    for (const file of files) {
        if (!isMediaFile(file)) continue;

        // Padrão principal: S01E01. Se não achar, tenta um fallback pra
        // coleções numeradas "soltas" (ex: "Gumball 01 - ...",
        // "000 Pica Pau - ...") — trata como temporada única (T1), pegando
        // o primeiro número que aparecer no nome do arquivo como episódio.
        // Sem isso, arquivos nesse formato eram simplesmente ignorados.
        let temporada: number;
        let episodio: number;

        const match = file.match(/S(\d+)E(\d+)/i);
        if (match) {
            temporada = parseInt(match[1]);
            episodio = parseInt(match[2]);
        } else {
            const baseName = path.basename(file);
            const flat = baseName.match(/(\d{1,4})/);
            if (!flat) continue; // nenhum número identificável, aí sim pula

            temporada = 1;
            episodio = parseInt(flat[1]);
        }

        const existing = db.prepare('SELECT id, faixas_permitidas FROM media WHERE caminho_arquivo = ?').get(file) as any;
        if (existing) {
            const currentFaixas = JSON.parse(existing.faixas_permitidas);
            const newFaixas = config.faixas;
            if (JSON.stringify(currentFaixas) !== JSON.stringify(newFaixas)) {
                db.prepare('UPDATE media SET faixas_permitidas = ? WHERE id = ?').run(JSON.stringify(newFaixas), existing.id);
                console.log(`Updated faixas for ${slug} episode: ${path.basename(file)}`);
            }
            continue;
        }

        try {
            const duration = await getFileDuration(file);
            let titulo = path.basename(file, path.extname(file));
            // Try to load serie-info.json for metadata enrichment
            const infoPath = path.join(config.pasta, 'serie-info.json');
            let sinopse = '';
            let thumb_path = '';
            
            if (fs.existsSync(infoPath)) {
                try {
                    const info = JSON.parse(fs.readFileSync(infoPath, 'utf-8'));
                    if (info.temporadas && info.temporadas[temporada] && info.temporadas[temporada].episodios && info.temporadas[temporada].episodios[episodio]) {
                        const epInfo = info.temporadas[temporada].episodios[episodio];
                        titulo = epInfo.titulo || titulo;
                        sinopse = epInfo.sinopse || '';
                        thumb_path = epInfo.thumb_path || '';
                    }
                } catch (e) {
                    console.error(`Error reading serie-info.json for ${slug}`, e);
                }
            }

            db.prepare(`
                INSERT INTO media (slug_serie, temporada, episodio, titulo, sinopse, caminho_arquivo, duracao_segundos, thumb_path, faixas_permitidas)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(slug, temporada, episodio, titulo, sinopse, file, duration, thumb_path, JSON.stringify(config.faixas));
            
            console.log(`Added episode: ${slug} S${temporada}E${episodio}`);
        } catch (err) {
            console.error(`Error probing file ${file}:`, err);
        }
    }
}

async function scanFilmes(config: FilmeCatalogoConfig) {
    if (!fs.existsSync(config.pasta)) {
        console.warn(`Pasta de filmes não encontrada: ${config.pasta}`);
        return;
    }

    const files = getAllFiles(config.pasta);
    for (const file of files) {
        if (!isMediaFile(file)) continue;

        const existing = db.prepare('SELECT id, faixas_permitidas FROM filmes WHERE caminho_arquivo = ?').get(file) as any;
        if (existing) {
            const currentFaixas = JSON.parse(existing.faixas_permitidas);
            if (JSON.stringify(currentFaixas) !== JSON.stringify(config.faixas)) {
                db.prepare('UPDATE filmes SET faixas_permitidas = ? WHERE id = ?').run(JSON.stringify(config.faixas), existing.id);
                console.log(`Updated faixas for filme: ${path.basename(file)}`);
            }
            continue;
        }

        try {
            const duration = await getFileDuration(file);
            let titulo = path.basename(file, path.extname(file));
            let sinopse = '';
            let thumb_path = '';

            // Metadados opcionais por filme, mesma pasta do arquivo
            const infoPath = path.join(path.dirname(file), 'filme-info.json');
            if (fs.existsSync(infoPath)) {
                try {
                    const info = JSON.parse(fs.readFileSync(infoPath, 'utf-8'));
                    titulo = info.titulo || titulo;
                    sinopse = info.sinopse || '';
                    thumb_path = info.thumb_path || '';
                } catch (e) {
                    console.error(`Erro lendo filme-info.json para ${file}`, e);
                }
            }

            db.prepare(`
                INSERT INTO filmes (titulo, sinopse, caminho_arquivo, thumb_path, duracao_segundos, faixas_permitidas)
                VALUES (?, ?, ?, ?, ?, ?)
            `).run(titulo, sinopse, file, thumb_path, duration, JSON.stringify(config.faixas));

            console.log(`Filme adicionado: ${titulo}`);
        } catch (err) {
            console.error(`Erro ao processar filme ${file}:`, err);
        }
    }
}

async function scanBumper(slug: string, config: BumperConfig) {
    if (!fs.existsSync(config.pasta)) return;

    const files = getAllFiles(config.pasta);
    for (const file of files) {
        if (!isMediaFile(file)) continue;

        const existing = db.prepare('SELECT id, faixas_permitidas FROM bumpers WHERE caminho_arquivo = ?').get(file) as any;
        if (existing) {
            const currentFaixas = JSON.parse(existing.faixas_permitidas);
            const newFaixas = config.faixas;
            if (JSON.stringify(currentFaixas) !== JSON.stringify(newFaixas)) {
                db.prepare('UPDATE bumpers SET faixas_permitidas = ? WHERE id = ?').run(JSON.stringify(newFaixas), existing.id);
                console.log(`Updated faixas for bumper: ${path.basename(file)}`);
            }
            continue;
        }

        try {
            const duration = await getFileDuration(file);
            db.prepare(`
                INSERT INTO bumpers (slug, caminho_arquivo, duracao_segundos, faixas_permitidas, peso_serie_slug)
                VALUES (?, ?, ?, ?, ?)
            `).run(slug, file, duration, JSON.stringify(config.faixas), config.peso_serie || null);
            
            console.log(`Added bumper: ${slug} (${path.basename(file)})`);
        } catch (err) {
            console.error(`Error probing bumper ${file}:`, err);
        }
    }
}

async function scanChamadas(chamadasPath: string) {
    // Expected structure: chamadas/[slug_atual]-[slug_proximo]/file.mp4 or chamadas/[slug_proximo]/file.mp4
    const entries = fs.readdirSync(chamadasPath, { withFileTypes: true });
    
    for (const entry of entries) {
        const fullPath = path.join(chamadasPath, entry.name);
        if (entry.isDirectory()) {
            const subFiles = getAllFiles(fullPath);
            for (const file of subFiles) {
                if (!isMediaFile(file)) continue;

                const existing = db.prepare('SELECT id FROM chamadas WHERE caminho_arquivo = ?').get(file);
                if (existing) continue;

                try {
                    const duration = await getFileDuration(file);
                    let slug_atual: string | null = null;
                    let slug_proximo: string | null = null;

                    if (entry.name.includes('-')) {
                        [slug_atual, slug_proximo] = entry.name.split('-');
                    } else {
                        slug_proximo = entry.name;
                    }

                    db.prepare(`
                        INSERT INTO chamadas (slug_atual, slug_proximo, caminho_arquivo, duracao_segundos)
                        VALUES (?, ?, ?, ?)
                    `).run(slug_atual, slug_proximo, file, duration);
                    
                    console.log(`Added chamada: ${entry.name}`);
                } catch (err) {
                    console.error(`Error probing chamada ${file}:`, err);
                }
            }
        } else if (isMediaFile(fullPath)) {
            // Generics in the root of chamadas folder
            const existing = db.prepare('SELECT id FROM chamadas WHERE caminho_arquivo = ?').get(fullPath);
            if (existing) continue;

            try {
                const duration = await getFileDuration(fullPath);
                db.prepare(`
                    INSERT INTO chamadas (slug_atual, slug_proximo, caminho_arquivo, duracao_segundos)
                    VALUES (NULL, NULL, ?, ?)
                `).run(fullPath, duration);
                console.log(`Added generic chamada: ${entry.name}`);
            } catch (err) {
                console.error(`Error probing generic chamada ${fullPath}:`, err);
            }
        }
    }
}

function getAllFiles(dirPath: string, arrayOfFiles: string[] = []): string[] {
    const files = fs.readdirSync(dirPath);

    files.forEach((file) => {
        if (fs.statSync(dirPath + "/" + file).isDirectory()) {
            arrayOfFiles = getAllFiles(dirPath + "/" + file, arrayOfFiles);
        } else {
            arrayOfFiles.push(path.join(dirPath, "/", file));
        }
    });

    return arrayOfFiles;
}

function isMediaFile(file: string): boolean {
    // Define quais extensões de arquivo são consideradas mídias suportadas.
    const ext = path.extname(file).toLowerCase();
    return ['.mp4', '.mkv', '.avi', '.mov', '.ts'].includes(ext);
}

