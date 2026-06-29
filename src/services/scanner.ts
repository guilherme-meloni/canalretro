import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import ffmpeg from 'fluent-ffmpeg';
import { CanalConfig, SerieConfig, BumperConfig } from '../types';

const dbPath = path.join(__dirname, '../../data/canalretro.db');
const db = new Database(dbPath);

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

        // Regex S(\d+)E(\d+)
        const match = file.match(/S(\d+)E(\d+)/i);
        if (!match) continue;

        const temporada = parseInt(match[1]);
        const episodio = parseInt(match[2]);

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
