# Google Tag Manager — roteiro para a vitrine nova

Container: GTM-NGDF9QCF. GA4: G-6BP4LNQS9P. Ads: AW-779413042.
Conversão existente: [WPP] Botão Principal — conversion ID 779413042, label BFO0CPuMrPYYELLM0_MC.
**Não criar outra ação de conversão no Google Ads.** O nome das tags abaixo é apenas organização no contêiner. A tag nova usa a ação antiga; os acionadores são mutuamente exclusivos por domínio.

O site antigo continuará em produção nesta fase. Faça as alterações em rascunho e publique somente após conferência. Exportar a versão atual em Administrador → Exportar contêiner, para rollback. Não importar/substituir o contêiner inteiro. Não ativar o código do site novo antes de publicar os acionadores separados.

## A. Separar as cinco tags existentes
Crie acionadores do tipo indicado, com a variável incorporada Page Hostname (Nome do host da página), condição corresponde à RegEx:
```
^(www\.)?canilvalletantiauguri\.com\.br$
```
(sem barras delimitadoras). Para o novo site a expressão será:
```
^(www\.)?valletantiauguri\.com\.br$
```
Se algum outro domínio legítimo usa o contêiner, preserve-o na condição legada após conferir a auditoria. Não use a condição "contém valletantiauguri.com.br", pois o domínio antigo também a contém.

1. LEGADO - Initialization: Inicialização, alguns eventos de inicialização, host antigo.
2. LEGADO - All Pages: Visualização de página, algumas visualizações, host antigo.
3. WPP Principal legado: conservar "Click URL contém wa.me" e adicionar a condição exata do host antigo (Clique - Apenas links, alguns cliques).
4. Substituir apenas os acionadores das cinco tags:
   - [Wpp] - Botão Principal → WPP Principal legado.
   - Tag - GADS → LEGADO - Initialization.
   - Tag do Google G-6BP4LNQS9P → LEGADO - Initialization.
   - Vinculador de conversões → LEGADO - Initialization.
   - Tag - RMKT → LEGADO - All Pages.
Não altere configurações, conta, label ou consentimento das tags legadas nesta fase. Validar no modo Visualizar do domínio antigo que os disparos existentes se mantêm. Se não for possível criar o acionador de inicialização parcial, use uma exceção do novo host do tipo correspondente e teste os demais domínios conhecidos.

## B. Variáveis
Ative Page Hostname em Variáveis incorporadas.
Crie uma variável do tipo Variável da camada de dados (Data Layer Variable), versão 2, para cada nome abaixo. O nome visível pode ser "DLV - valle_event_id", por exemplo.
- valle_analytics (booleano)
- valle_ads (booleano)
- valle_event_id (UUID do evento)
- valle_seller
- valle_puppy_id
- valle_site
- valle_page_location
- valle_items (array para GA4 view_item)

A camada de dados é preenchida pelo tracker; não é necessário criar escutadores JavaScript nem disparar conversões por Click URL no domínio novo. Campos sem valor são nulos e não carregam valor de evento anterior.

## C. Acionadores da vitrine nova
Crie acionadores tipo Evento personalizado (Custom Event) com o nome do evento exatamente igual ao da tabela; selecione Alguns eventos personalizados, condições Page Hostname corresponde à RegEx do novo domínio + variável DLV da permissão igual a true. GTM compara booleano com o valor de filtro true; confira no Preview que a variável é true e não texto indefinido.

| Nome visível | Nome do evento | Permissão |
|---|---|---|
| VT novo - Analytics ready | valle_analytics_ready | valle_analytics |
| VT novo - Ads ready | valle_ads_ready | valle_ads |
| VT novo - Page view | valle_site_visit | valle_analytics |
| VT novo - Puppy view | valle_puppy_view | valle_analytics |
| VT novo - WhatsApp GA4 | valle_whatsapp_click | valle_analytics |
| VT novo - WhatsApp Ads | valle_whatsapp_click | valle_ads |

## D. Tags Google do novo domínio
Criar novas tags específicas do novo domínio, não editar as configurações das legadas. Em Configurações avançadas / Configurações de consentimento, exija consentimento adicional da finalidade indicada, além da condição do acionador.

| Nome | Tipo e configuração | Acionador |
|---|---|---|
| VT novo - Google tag GA4 | Tag do Google G-6BP4LNQS9P; definir parâmetro de configuração send_page_view=false para page_view manual; allow_google_signals=false; não ativar dados fornecidos pelo usuário | VT novo - Analytics ready |
| VT novo - Google tag Ads | Tag do Google AW-779413042; não ativar dados fornecidos pelo usuário; não criar segundo destino GA4 | VT novo - Ads ready |
| VT novo - Conversion Linker | Vinculador de conversões, mesmo prefixo padrão _gcl; sem acrescentar novos domínios agora | VT novo - Ads ready |
| VT novo - Ads WhatsApp | Acompanhamento de conversões do Google Ads; ID 779413042; label BFO0CPuMrPYYELLM0_MC; ID da transação = DLV valle_event_id; não atribuir valor monetário fictício | VT novo - WhatsApp Ads |

As tags GA4 exigem analytics_storage; as de Ads exigem ad_storage e ad_user_data (remarketing, se for ativado, também ad_personalization).
O consentimento é inicializado/atualizado pelo código do site antes de o contêiner ser carregado. Não crie outra CMP nem injete gtag.js no HTML. As tags só devem reagir aos eventos autorizados. Se houver conexão de múltiplos destinos no Google tag, confira em configuração/destinos que GA4 e Ads não enviem pings à finalidade recusada. Se houver compartilhamento que impeça essa segregação, não habilite os interruptores até revisar as configurações. O script externo é carregado apenas após autorização de pelo menos uma finalidade e nunca em localhost/preview do Worker.

### Eventos GA4
Crie três tags Evento do GA4 (Google Analytics: evento do GA4). Use ID G-6BP4LNQS9P e selecione uma tag de configuração existente do novo domínio caso a interface solicite. Não dispare a mesma tag em All Pages. 
- VT novo - GA4 page_view: nome do evento page_view, acionador VT novo - Page view.
- VT novo - GA4 view_item: nome do evento view_item, acionador VT novo - Puppy view.
- VT novo - GA4 whatsapp_click: nome do evento whatsapp_click, acionador VT novo - WhatsApp GA4.
Acrescente em todas:
  page_location = {{DLV - valle_page_location}}
  event_id = {{DLV - valle_event_id}}
  site_hostname = {{DLV - valle_site}}
Nos eventos view_item e whatsapp_click:
  seller = {{DLV - valle_seller}}
  puppy_id = {{DLV - valle_puppy_id}}
Somente em view_item:
  items = {{DLV - valle_items}}
O evento view_item usa ID interno e descrição genérica, sem dados de cliente. Não passar link de contato, referência VT, telefone, e-mail ou identificadores publicitários como parâmetros customizados do GA4.
Se necessário, em Sequenciamento de tags na configuração avançada dos eventos GA4, garanta a inicialização da Google tag antes do evento, sem gerar outro page_view.

Registre em GA4, se quiser analisar depois, dimensões personalizadas de escopo evento seller, puppy_id e site_hostname. Marcar whatsapp_click como evento principal no GA4 é opcional; **não importar como segunda conversão principal no Google Ads**, pois a tag direta já usa a ação existente.

## E. Revisar coleta automática e consentimento
No GA4, confira Medição otimizada do fluxo. Cliques externos automáticos podem coletar também URLs de WhatsApp completas (incluindo texto). Evite essa coleta: desligue a medição automática de cliques de saída após alinhar o impacto sobre o domínio antigo, ou use configuração isolada. Confira se Page views automáticos adicionais não duplicam o evento manual. Revise recursos de dados fornecidos por usuário / conversões otimizadas para que dados de clientes do admin não sejam coletados. Não desative configurações globais sem avaliar o site antigo.
No novo domínio, não instale a tag de remarketing legado novamente em All Pages. Para esta fase o Google Ads base e a conversão são suficientes; remarketing específico, quando necessário e permitido, será configurado explicitamente com o consentimento de publicidade.
Meta Pixel é disparado diretamente pelo marketing-tracker.js; não adicionar Meta também no GTM. Isso evita duas origens do mesmo PageView/Contact.
A Consent Overview pode ser ativada no contêiner para revisar o controle de tags. Não usar o Preview como prova de disparo real local: localhost/preview estão protegidos de envio externo. Verifique no Tag Assistant em produção controlada antes de atualizar URLs das campanhas.

## F. Publicação
1. Preview primeiro do site antigo com o novo rascunho (confira que as tags existentes continuam disparando como antes).
2. Envie/publicar a versão GTM nomeada "Valle - Vitrine nova - consentimento e conversão WhatsApp".
3. Só então alterar googleEnabled:true no marketing-config.js do site novo.
4. Em separado, liberar metaEnabled:true após revisar Meta. Se ainda não for possível revisar permissões/destinos, manter false.
5. Seguir docs/01_INSTALACAO_E_TESTES.md: migration Supabase, testes locais, commit, deploy GitHub/Cloudflare, testes controlados no domínio novo.
6. No Tag Assistant, após aceitar apenas análise, só GA4; após aceitar apenas publicidade, só Google Ads/Pixel; ambos, ambos; rejeitar ambos, nada. Testar três CTAs (geral, card, modal) e botão de compartilhamento de artigo. Só o contato comercial deve disparar conversão. Validar múltiplos cliques intencionais e deduplicação de duplo clique.
7. Se a conversão do clique manual estiver duplicada, verificar se a tag legada disparou no domínio novo, se algum disparo automático está ativo, ou se existe importação GA4 duplicada no Ads; corrigir antes de trocar destinos dos anúncios.

Referências oficiais:
https://developers.google.com/tag-platform/security/guides/consent?hl=pt-br
https://developers.google.com/tag-platform/security/concepts/consent-mode
https://support.google.com/tagmanager/answer/6105160
https://support.google.com/tagmanager/answer/7679219
https://developers.facebook.com/docs/meta-pixel/
