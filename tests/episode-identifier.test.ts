import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { analyzeCollection, identifyEpisode, seasonFromPath } from '../src/services/episode-identifier';

test('recognizes explicit episode patterns and paired segments', () => {
    for (const [name, season, episode] of [['Serie S01E01.mkv',1,1],['Serie S1E1.mp4',1,1],['Serie T01E05.mkv',1,5],['Serie 1x07.mkv',1,7],['Episódio 09 - Nome.mp4',1,9],['EP 010.mkv',1,10]] as const) {
        const item = identifyEpisode(name);
        assert.equal(item.status,'identified',name); assert.equal(item.season,season); assert.equal(item.episode,episode);
    }
    const pair = identifyEpisode('Serie S02E03-04.mkv');
    assert.equal(pair.episode,3); assert.equal(pair.secondEpisode,4);
    const segment = identifyEpisode('Serie S02E03B.mkv'); assert.equal(segment.segment,'B');
});

test('season folders are detected while folder ranges are not episode numbers', () => {
    for (const [folder, expected] of [['Temporada-1',1],['1ª Temporada',1],['1a Temporada',1],['Season 03',3],['S4',4],['Décima Temporada',10]] as const)
        assert.equal(seasonFromPath(`/library/${folder}/arquivo.mkv`),expected,folder);
    assert.equal(identifyEpisode('/library/s03e1-19/arquivo.mkv').status,'unidentified');
});

test('does not treat series name digits, technical tokens, years, or extensions as episodes', () => {
    for (const name of ['Ben 10.mp4','Sem numero.mp4','Show 1080p x265 2015.mkv','Show WEB-DL 720p.mp4']) {
        const item=identifyEpisode(name,{seriesName:'Ben 10'});
        assert.equal(item.status,'unidentified',name);
    }
    assert.equal(identifyEpisode('Show S01E1080p.mkv').status,'unidentified');
    assert.equal(identifyEpisode('Show 1x2015.mkv').status,'unidentified');
});

test('absolute numbers remain review candidates unless collection-wide evidence resolves them', () => {
    const one=identifyEpisode('001 - Primeiro.mkv',{seriesName:'Pica-Pau'});
    assert.equal(one.status,'absolute_candidate');
    const series=analyzeCollection(['/c/000 Pica-Pau - A.mkv','/c/001 Pica-Pau - B.mkv','/c/002 Pica-Pau - C.mkv'],'Pica-Pau');
    assert.equal(series.mode,'absolute');
    assert.equal(identifyEpisode('/c/001 - B.mkv',{collectionMode:series.mode}).status,'identified');
    assert.equal(identifyEpisode('/c/001 - B.mkv',{collectionMode:'season'}).status,'absolute_candidate');
    const gumball=analyzeCollection(['/c/Gumball 01 - A.mkv','/c/Gumball 02 - B.mkv','/c/Gumball 03 - C.mkv'],'O Incrível Mundo de Gumball');
    assert.equal(gumball.mode,'absolute');
    assert.equal(identifyEpisode('/c/Gumball 01 - A.mkv',{seriesName:'O Incrível Mundo de Gumball',collectionMode:gumball.mode}).episode,1);
});

test('separates films, specials and title-only files', () => {
    assert.equal(identifyEpisode('Apenas Um Show O Filme 2015 720p.mkv').status,'movie_candidate');
    assert.equal(identifyEpisode('Especial de Natal.mkv').status,'special');
    assert.equal(identifyEpisode('O Episódio sem número.mkv').status,'unidentified');
});
