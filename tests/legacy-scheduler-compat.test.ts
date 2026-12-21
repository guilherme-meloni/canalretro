import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { Scheduler } from '../src/services/scheduler';
import { MovieScheduler } from '../src/services/movie-scheduler';
import { SeriesScheduler } from '../src/services/series-scheduler';

test('legacy Retro, Filmes and individual series schedulers coexist with injected isolated database', async () => {
    const db = new Database(':memory:');
    try {
        db.exec(`
            CREATE TABLE media (id INTEGER PRIMARY KEY, slug_serie TEXT NOT NULL, titulo TEXT NOT NULL, temporada INTEGER, episodio INTEGER,
                sinopse TEXT, caminho_arquivo TEXT NOT NULL, thumb_path TEXT, duracao_segundos INTEGER NOT NULL,
                faixas_permitidas TEXT NOT NULL, ultima_exibicao INTEGER DEFAULT 0, total_exibicoes INTEGER DEFAULT 0,
                shuffle_restante TEXT, shuffle_anterior_ultimo_id INTEGER);
            CREATE TABLE filmes (id INTEGER PRIMARY KEY, titulo TEXT NOT NULL, sinopse TEXT, caminho_arquivo TEXT NOT NULL,
                thumb_path TEXT, duracao_segundos INTEGER NOT NULL, faixas_permitidas TEXT NOT NULL, ultima_exibicao INTEGER DEFAULT 0, total_exibicoes INTEGER DEFAULT 0);
            CREATE TABLE bumpers (id INTEGER PRIMARY KEY, slug TEXT NOT NULL, caminho_arquivo TEXT NOT NULL, duracao_segundos INTEGER NOT NULL,
                faixas_permitidas TEXT NOT NULL, peso_serie_slug TEXT);
            CREATE TABLE chamadas (id INTEGER PRIMARY KEY, slug_atual TEXT, slug_proximo TEXT, caminho_arquivo TEXT NOT NULL, duracao_segundos INTEGER NOT NULL);
            CREATE TABLE serie_channels (slug_serie TEXT PRIMARY KEY, episodio_atual_id INTEGER NOT NULL, start_time INTEGER NOT NULL,
                end_time INTEGER NOT NULL, shuffle_restante TEXT, shuffle_anterior_ultimo_id INTEGER);
            CREATE TABLE schedule (id INTEGER PRIMARY KEY AUTOINCREMENT, bloco_id TEXT, tipo TEXT NOT NULL, media_id INTEGER, slug_serie TEXT,
                caminho_arquivo TEXT NOT NULL, seek_inicio REAL DEFAULT 0, seek_fim REAL, start_time INTEGER NOT NULL, end_time INTEGER NOT NULL,
                status TEXT DEFAULT 'queued', faixa_horaria TEXT, ordem_no_bloco INTEGER, canal TEXT NOT NULL DEFAULT 'retro', station_id TEXT);
            INSERT INTO media (id,slug_serie,titulo,temporada,episodio,caminho_arquivo,duracao_segundos,faixas_permitidas)
                VALUES (1,'serie-a','Ep',1,1,'/fake/episode.mp4',1200,'["manha","tarde","noite","madrugada"]');
            INSERT INTO filmes (id,titulo,caminho_arquivo,duracao_segundos,faixas_permitidas) VALUES (1,'Filme','/fake/movie.mp4',7200,'["manha","tarde","noite","madrugada"]');
        `);
        const config: any = {
            faixas: { manha: { inicio: '06:00', fim: '12:00' }, tarde: { inicio: '12:00', fim: '18:00' }, noite: { inicio: '18:00', fim: '00:00' }, madrugada: { inicio: '00:00', fim: '06:00' } },
            series: { 'serie-a': { slug: 'serie-a', nome: 'Série A', pasta: '/fake', faixas: ['manha'] } },
            filmes: { pasta: '/fake', faixas: ['manha'] }, bumpers: {}, chamadas_path: '/fake', admin_password_hash: '',
        };
        await new Scheduler(config, db).run();
        await new MovieScheduler(config, db).run();
        await new SeriesScheduler(config, db).run();
        assert.ok((db.prepare("SELECT COUNT(*) AS n FROM schedule WHERE canal = 'retro'").get() as any).n > 0);
        assert.ok((db.prepare("SELECT COUNT(*) AS n FROM schedule WHERE canal = 'filmes'").get() as any).n > 0);
        assert.equal((db.prepare("SELECT COUNT(*) AS n FROM schedule WHERE canal = 'retro' AND station_id != 'station-cartoon-network'").get() as any).n, 0);
        assert.ok(db.prepare("SELECT 1 FROM serie_channels WHERE slug_serie = 'serie-a'").get());
    } finally {
        db.close();
    }
});
