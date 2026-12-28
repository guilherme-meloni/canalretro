const labels = {
  completed:'Concluído', complete:'Concluído', running:'Em andamento', pending:'Pendente', queued:'Na fila',
  finished:'Finalizado', playing:'Em reprodução', ambiguous:'Precisa de revisão', suggested:'Sugestão disponível', no_match:'Correspondência não encontrada',
  failed:'Falhou', cancelled:'Cancelado', canceled:'Cancelado', full:'Completo', dry_run:'Simular sem alterar',
  station:'Emissora', channel:'Canal individual', locked:'Campo protegido', inherited:'Herdado', manual:'Manual',
  confirmed:'Confirmado', rejected:'Rejeitado', approved:'Aprovado', active:'Ativo', inactive:'Inativo',
  bumper:'Bumper', call:'Chamada', movie:'Filme', episode:'Episódio', series:'Série',
  scanner:'Varredura do acervo', tmdb:'TMDB', gemini:'Gemini', import:'Importação', preset:'Preset', user:'Manual',
  scheduled:'Programado', processing:'Processando', paused:'Pausado', cancelling:'Cancelando', canceling:'Cancelando', resumable:'Pode retomar', error:'Erro',
  title:'Título', season:'Temporada', episode:'Episódio', overview:'Sinopse', mapping:'Associação com o TMDB',
  night:'Madrugada', morning:'Manhã', afternoon:'Tarde', evening:'Noite', any:'Qualquer horário',
  'dry-run':'Simular alterações', preset:'Modelo de classificação', presets:'Modelos de classificação'
};
export function label(value, fallback='Indisponível') {
  if (value === null || value === undefined || value === '') return fallback;
  const key=String(value).trim().toLocaleLowerCase('pt-BR');
  return labels[key] || key.replace(/[_-]+/g,' ').replace(/\b\p{L}/gu,letter=>letter.toLocaleUpperCase('pt-BR'));
}
export function humanError(error, fallback='A operação não foi concluída.') {
  const raw=String(error?.message||error||'').trim();
  const known={
    'Candidate has no catalog episode':'Esta proposta ainda não tem episódio correspondente no catálogo. Escolha uma correspondência manual antes de aplicar títulos.',
    'Candidate is locked':'Esta correspondência está protegida. Desbloqueie-a antes de editar.',
    'Media or catalog episode is unavailable':'O arquivo ou o episódio do catálogo não está mais disponível. Atualize a lista e tente novamente.',
    'Unknown series slug':'A série selecionada não está mais cadastrada. Atualize a página.',
    'Session expired':'Sua sessão terminou. Entre novamente.',
    'Unauthorized':'É necessário entrar com a conta administrativa.'
  };
  if (known[raw]) return known[raw];
  if (/^HTTP \d+$/.test(raw)) return `${fallback} O servidor respondeu ${raw}. Tente novamente.`;
  return raw || fallback;
}
