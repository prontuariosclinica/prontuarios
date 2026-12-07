// Configuração do Sistema de Prontuários.
// Preencha com os dados do seu projeto no Supabase (Project Settings > API Keys).
// A chave pública ("publishable key", começa com sb_publishable_) pode ficar aqui: ela não dá acesso a nada sem login,
// porque o banco só libera os dados para usuários cadastrados (regras de segurança).
window.PRONTUARIOS_CONFIG = {
  supabaseUrl: 'https://agicexcnmjkwyukrieha.supabase.co',          // ex.: https://abcdefghijkl.supabase.co
  supabaseAnonKey: 'sb_publishable_tjRzRSrb3BZiTozaSBhgmA_HEdOowZ_',  // começa com sb_publishable_...

  // Página onde ficam os instaladores (preenchida depois de criar o repositório no GitHub)
  paginaDownload: 'https://github.com/prontuariosclinica/prontuarios/releases/latest',

  // Se um dia o programa instalado precisar ser reinstalado, aumente este número
  versaoMinimaPrograma: '1.0.0',
};
