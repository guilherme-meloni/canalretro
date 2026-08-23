export interface CanalConfig {
    faixas: {
        [key: string]: {
            inicio: string;
            fim: string;
        }
    };
    series: {
        [key: string]: SerieConfig;
    };
    filmes: FilmeCatalogoConfig;
    bumpers: {
        [key: string]: BumperConfig;
    };
    chamadas_path: string;
    admin_password_hash: string;
}

export interface FilmeCatalogoConfig {
    pasta: string;
    faixas: string[];
}

export interface SerieConfig {
    slug: string;
    nome: string;
    pasta: string;
    faixas: string[];
    tmdb_id?: number;
}

export interface BumperConfig {
    pasta: string;
    faixas: string[];
    peso_serie?: string;
}

export interface MediaEntry {
    id?: number;
    slug_serie: string;
    temporada: number;
    episodio: number;
    titulo: string;
    sinopse: string;
    caminho_arquivo: string;
    duracao_segundos: number;
    thumb_path: string;
    faixas_permitidas: string[]; // as JSON in DB
    ultima_exibicao: number;
    total_exibicoes: number;
}

export interface BumperEntry {
    id?: number;
    slug: string;
    caminho_arquivo: string;
    duracao_segundos: number;
    faixas_permitidas: string[]; // as JSON in DB
    peso_serie_slug?: string;
    segmentos?: { inicio: number; fim: number; label: string }[]; // como JSON no banco de dados
}

export interface FilmeEntry {
    id?: number;
    titulo: string;
    sinopse: string;
    caminho_arquivo: string;
    thumb_path: string;
    duracao_segundos: number;
    faixas_permitidas: string[]; // as JSON in DB
    ultima_exibicao: number;
    total_exibicoes: number;
}

export interface ChamadaEntry {
    id?: number;
    slug_atual?: string;
    slug_proximo?: string;
    caminho_arquivo: string;
    duracao_segundos: number;
}

