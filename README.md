# Sistema de Prontuários (versão independente)

Busca e cadastro de pacientes por CPF, nome ou telefone, número de prontuário sequencial,
anamnese, termos de consentimento, impressão direta, retirada e devolução de prontuários,
fechamento do dia e relatórios. Os dados ficam no Supabase e aparecem na hora em todas as máquinas.

## Pastas

| Pasta | O que é |
| --- | --- |
| `web/` | As telas do sistema. Publicadas automaticamente no GitHub Pages a cada mudança. |
| `web/config.js` | Endereço e chave pública do Supabase (preencher uma vez). |
| `desktop/` | Programa instalado (Windows e Mac): abre o sistema e imprime direto na impressora. |
| `supabase/01_estrutura.sql` | Tabelas, regras de segurança e tempo real. Rodar uma vez no SQL Editor. |
| `supabase/02_termos_padrao.sql` | Textos dos termos da clínica. Rodar uma vez. **Não vai para o GitHub.** |
| `.github/workflows/` | Publicação do site e geração dos instaladores. |

## Atualizações

- **Telas (o dia a dia):** qualquer mudança em `web/` é publicada sozinha. As máquinas abertas
  recarregam sozinhas quando ninguém está digitando (ou mostram "Atualizar agora").
- **Programa instalado (raro):** aba Actions → "Gerar instaladores (Windows e Mac)" → Run workflow.
  Os instaladores aparecem em Releases.

## Usuários

Somente quem for cadastrado em Supabase → Authentication → Users entra no sistema.
Na tabela `perfis`, `papel = admin` libera Configurações e Termos; `equipe` usa o resto.
