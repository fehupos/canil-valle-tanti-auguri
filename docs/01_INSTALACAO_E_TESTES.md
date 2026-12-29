# Valle Tanti Auguri — Marketing v2
Base: arquivo enviado pelo Felipe, Git commit e163ce86f88d969761623aea997a29c063d41d91.
Escopo: SITE PÚBLICO do Caio, não o sistema React de gestão.

## Entrega
- Substituir os arquivos do ZIP na raiz do site. Os arquivos originais não modificados também estão incluídos para facilitar a conferência.
- index.html e blog.html mantêm o layout, os links existentes e o número do Caio; adicionam privacidade, tracker e evento de detalhes do filhote.
- marketing-config.js: dois interruptores de publicação, IDs públicos e mapa telefone → vendedor. **googleEnabled e metaEnabled começam false de propósito.**
- marketing-tracker.js: registro de eventos, origem, consentimento, dataLayer, Meta Pixel, IDs únicos e referência de atendimento. A URL de compartilhamento do blog não é um contato comercial.
- marketing-privacy.js/css e privacidade.html: preferências e aviso inicial de privacidade.
- src/marketing-event.js: validação, limite de tamanho, deduplicação via PostgREST e proteção do ambiente de testes.
- functions/api/marketing-event.js: usa o mesmo handler do Worker; não há mais duas implementações distintas.
- src/worker.js, wrangler.jsonc, robots.txt, package.json e package-lock.json não foram alterados.
- .assetsignore exclui código de backend, testes, documentação, configurações e arquivos de credenciais do conjunto de arquivos públicos.
- supabase/marketing_v2_20261228.sql: migração incremental.
- tests/: testes Node e roteiro de navegador isolado (opcional).

## 1. Instalar localmente
PowerShell:
    cd "C:\Users\felip\Desktop\vt-sytem\site\canil-valle-tanti-auguri"
    git status
    git branch backup-marketing-v2
Se a branch de backup já existir, escolha outro nome. Extraia o ZIP fora do repositório e copie seu conteúdo para a raiz do site, aceitando substituições. NÃO remova .git, .dev.vars, .env ou outros arquivos locais. Confirme com git status. Não realize push neste ponto.

## 2. Teste local sem gravar em produção
    node --test tests/*.test.mjs
    npx wrangler dev

Abra janela anônima:
http://localhost:8787/?utm_source=instagram&utm_medium=paid_social&utm_campaign=teste_v2&fbclid=fb-teste&gclid=g-teste

F12 → Network / Rede → filtre marketing-event.
- Antes de consentimento: nenhum POST de marketing, nenhum script GTM ou Pixel.
- Rejeitar opcionais: nenhum POST; o WhatsApp abre normalmente.
- Limpe as preferências ou use o botão do rodapé; escolha Análise apenas: um POST site_visit (GCLID/FBCLID nulos).
- Abrir detalhe de filhote: puppy_view.
- Clicar no WhatsApp do card: whatsapp_click com seller Caio, puppy_id e referência VT; o telefone não muda.
- Aceitar ambos: IDs permitidos capturados (utilize nova aba privada/link do teste, pois uma mudança de consentimento reinicia a página). Verificar que o share de blog NÃO gera whatsapp_click.
- Cada POST válido recebe 204 e header X-Valle-Marketing-Mode: test-no-write em localhost e previews. Isso é esperado: **não há gravação no Supabase**. Nenhum script publicitário externo é carregado nesses ambientes mesmo se os interruptores estiverem true.
- Não é necessário usar a chave de produção para testar este endpoint local.
- Console: window.dataLayer.filter(x => x.event?.startsWith('valle_'))
- No Application → Session Storage: valle_mkt_session_v2 somente com análise permitida.
- No Application → Local Storage: valle_mkt_consent_v2 registra a escolha por 180 dias.
- Rejeitar depois de aceitar: dados próprios da sessão são removidos, scripts deixam de ser carregados na página reiniciada. Cookies de primeira parte conhecidos são limpos; dados históricos e cookies fora do alcance do site não são automaticamente apagados.
- Não deve ocorrer Paywall/bloqueio do catálogo, mesmo sem consentimento.
- Verifique a tela de acesso administrativo se ainda a utiliza: ela agora abre após recarregar em modo administrativo sem tags de marketing. Browsers com sessão/cache privado conhecido não carregam tags. O ideal é utilizar o sistema de gestão separado; este cuidado não é uma fronteira de segurança entre scripts de mesma origem e outras abas.
- O blog agora também registra site_visit e clique comercial; a página de compartilhamento não é um lead.

## 3. Verificar e migrar Supabase ANTES de publicar o novo Worker
No SQL Editor do projeto atual, verifique:
```sql
select event_name, count(*) from public.marketing_events group by event_name;
select conname, pg_get_constraintdef(oid)
from pg_constraint where conrelid='public.marketing_events'::regclass;
```
O histórico original possui site_visit e whatsapp_click. Se aparecerem eventos ou CHECKs diferentes dos esperados, envie o resultado antes de executar a migração.

Faça backup do esquema/da base seguindo o processo usual. Execute o arquivo supabase/marketing_v2_20261228.sql inteiro no SQL Editor.
A migração usa uma transação, adiciona colunas anuláveis, amplia o CHECK para puppy_view e cria índice único de event_id. Não apaga dados, não altera as funções de vendas, nem abre permissões ao frontend. O tracker antigo pode continuar inserindo linhas sem as novas colunas durante a etapa de migração. Clientes em cache com payload antigo após atualização do Worker receberão 400 até recarregarem: não aceitaremos eventos sem informação de consentimento.

Conferir colunas:
```sql
select column_name, data_type
from information_schema.columns
where table_schema='public' and table_name='marketing_events'
order by ordinal_position;
```
A página de marketing anteriormente entregue calcula visitas e contatos por event_name explicitamente, portanto puppy_view não entra nesses indicadores. A versão atual do banco e do sistema de gestão não foi consultada ao vivo. Não se espera alteração nos contratos ou vendas. O relatório não exibe o novo evento de visualização nem os novos campos até futura atualização da interface.

## 4. Configurar Google Tag Manager (documento separado)
Siga docs/02_GTM_CONFIGURACAO.md. Crie uma versão rascunho, mantenha o site antigo ativo e restrinja suas regras ao domínio antigo. O Google Ads usará a mesma ação de conversão, mas uma tag específica para o novo domínio a partir de valle_whatsapp_click. Não configure outro acionador de clique no novo domínio.
Só depois de revisar/publicar o contêiner configure googleEnabled:true em marketing-config.js.

## 5. Meta
O código do Pixel é carregado diretamente pelo tracker com consentimento de publicidade (NÃO instalar novamente via GTM, plugin, assistente automático ou HTML). Pixel 884840049756530. A lista de permissões já foi configurada para os dois domínios. Conta Canil Valle confirmada; a outra conta ficará para depois, se necessária.
- Revisar se alguma campanha usa o JoinChat antigo. Não retirar/deletar esse evento durante a transição. No site novo a conversão chama-se Contact; após validação selecione o objetivo/evento adequado nas campanhas, se permitido pelas políticas aplicáveis.
- Desabilitar configuração automática de eventos/advanced matching para o novo site; se o painel só permitir mudança global, alinhe com o especialista antes, pois o site antigo está ativo. O código não fornece dados de cliente nem configura advanced matching.
- Verificar as regras comerciais/publicitárias aplicáveis da plataforma antes de utilizar eventos de otimização e remarketing.
- Depois dessas verificações, mude metaEnabled:true em marketing-config.js.
- Não gerar token de CAPI agora.

## 6. Privacidade — revisão antes da publicação
O aviso de privacidade é uma minuta técnica, não validação jurídica. Confirmar controlador legal, canal formal para solicitação de direitos, base de tratamento, retenção, parceiros, transferências, políticas aplicáveis e se o texto cobre a operação real. O sistema não apaga dados históricos ao revogar consentimento, nem possui rotina nova de retenção dos identificadores de marketing. Definir a retenção e exclusão adequada antes de usar dados para remarketing. Não colocar CPF/e-mail/telefones de clientes em URLs ou UTMs. A referência VT é pseudonimizada, não anônima.
A mudança faz com que apenas visitantes que concordem com análise sejam registrados no Supabase. Identificadores brutos de cliques somente quando análise E publicidade forem concedidas. Usuários que autorizam só publicidade podem gerar eventos publicitários mas não registros próprios. Os volumes históricos antes/depois não são diretamente comparáveis. A política de consentimento é aplicada à coleta da vitrine nova; não altera o site antigo.
A página original contém um módulo administrativo legado e recursos de terceiros já existentes. Adotamos a proteção de não instrumentar sessão/cache administrativo conhecido e de recarregar antes da entrada no modal. Não equivale a isolamento de dados; recomendamos usar o sistema de gestão separado e auditar o armazenamento legado antes de ampliar o uso de terceiros.
Não ligar ambos os interruptores se houver tags/configurações não revisadas. O código publicitário permanece desativado por padrão.

## 7. Publicar (depois de testes locais + etapas acima)
Não precisa alterar o wrangler.jsonc nem criar novos secrets: o Worker atual continua usando SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já configurados (confirmar presença no ambiente de produção). Não expor as chaves no Git.
    git status
    git diff --stat
    git check-ignore .env .dev.vars .ads.local.env
    git add .assetsignore index.html blog.html marketing-config.js marketing-tracker.js marketing-privacy.js marketing-privacy.css privacidade.html src/marketing-event.js functions/api/marketing-event.js supabase/marketing_v2_20261228.sql docs tests
    git diff --cached --name-only
    git commit -m "Integra marketing da vitrine com consentimento e eventos deduplicados"
    git push origin main
Verificar deploy automático Cloudflare do site. Se push rejeitado, não usar force push; revisar divergência. Não publicar por Wrangler diretamente se o fluxo já usa Git. Os arquivos docs/tests/supabase/src ficam excluídos dos assets.

## 8. Teste controlado em produção ANTES de redirecionar anúncios
Não clicar no próprio anúncio. Abra janela anônima e utilize UTMs de QA sem criar IDs de anúncio fictícios:
https://valletantiauguri.com.br/?utm_source=teste_interno&utm_medium=qa&utm_campaign=validacao_v2
- Google Tag Assistant: conectar ao domínio novo; confirmar que o GTM efetivamente carrega somente após consentimento. Verificar uma execução das tags por evento, não ambas as tags antigas e novas. Confirmar o estado de cada categoria e que somente as tags autorizadas disparam.
- GA4 DebugView/Tempo real: page_view, view_item, whatsapp_click; propriedade G-6BP4LNQS9P. Verificar uma visualização por carregamento. Sem consentimento de análise, nenhum evento de Analytics deve ser enviado.
- Meta Gerenciador de Eventos → Eventos de teste / Pixel Helper: Pixel 884840049756530, PageView, ViewContent, Contact uma vez por ação. Antes de publicidade e após rejeitar, nenhum script Pixel é carregado. O clique de compartilhar blog não é Contact.
- Google Ads: tag de conversão com ID 779413042 e label BFO0CPuMrPYYELLM0_MC; uma execução por clique válido. Verificar carregamento e diagnóstico, não esperar conversão atribuída a anúncio para um teste orgânico (latência dos relatórios).
- F12: POST 204 para marketing-event em produção sem o header test-no-write. 502 indica rejeição no Supabase; confirme migração e secrets; 503 indica backend sem configuração.
- Testar rejeitar ambos, analisar apenas, publicidade apenas, aceitação de ambos, voltar e revogar, atualizações de página, cards, CTA gerais e blog.
- Numa aba privada limpa: testar que sem consentimento não existe request publicitário; com uma única permissão, conferir os destinos de rede e cookies. Se tags Google compartilhadas gerarem tráfego para a finalidade recusada, NÃO liberar o site/campanhas; revisar destinos/configuração ou utilizar tags separadas. Não ativar coleta automática de dados pessoais.
- O teste local é de lógica e isolamento, não valida os serviços reais; o teste em produção é controlado e vem antes da migração dos anúncios.
```sql
select occurred_at,event_name,event_id,session_id,utm_source,utm_medium,utm_campaign,
       seller,puppy_id,site_hostname,gclid,fbclid,consent_analytics,consent_ads,consent_version
from public.marketing_events
where utm_campaign='validacao_v2'
order by occurred_at desc limit 30;
```
Identifique essas linhas como internas ao avaliar relatórios. Se necessário, posteriormente remova somente os IDs de teste confirmados, sem mexer no histórico. Não criamos coluna is_test neste momento para evitar exigir uma migração no dashboard de gestão.
Verificar integridade: a consulta abaixo deve retornar zero linhas.
```sql
select event_id,count(*) from public.marketing_events
where event_id is not null group by event_id having count(*)>1;
```

## 9. Posteriormente
Distribuição proporcional Caio/Geni: centralizar decisão no Worker e acrescentar números no mapeamento autorizado; identidade pela URL real, não por rótulo visual. Nenhuma regra de distribuição foi ativada. Para leads/vendas, conectar referência de atendimento + session_id + click IDs, preservar event_id para deduplicação de navegador/CAPI, definir consentimento, retenção, acesso e política das plataformas; não envia reservas/vendas nesta fase.
Proteção antifraude: o endpoint é público por necessidade; Origin/limite/validação e idempotência não autenticam o visitante nem impedem robôs de gerar IDs válidos. Configure rate limiting/bot protection de Cloudflare em /api/marketing-event conforme o tráfego real antes de campanhas.
O site antigo só deve ser desativado após confirmar a nova medição e atualizar campanhas/bios; redirecionamento 301 preservando caminhos compatíveis e parâmetros úteis.

## Testes realizados nesta entrega
Node: 12 testes automatizados passaram (lógica do tracker em VM e endpoint com Supabase simulado). Sintaxe de scripts inline e externos validada. Não houve requisição a contas publicitárias reais nem escrita no banco. O Chromium deste ambiente estava sem executável disponível e não foi possível rodar a inspeção visual/Playwright; o arquivo tests/marketing-browser.py é um roteiro opcional para um ambiente de testes isolado com Chromium/Playwright. O Wrangler e o PostgreSQL reais não foram executados aqui.
