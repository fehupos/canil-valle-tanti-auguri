// Consent UI. All markup is static; no user-supplied content is inserted.
(() => {
  if (!window.ValleMarketing || document.getElementById('valle-privacy-banner')) return;
  const api=window.ValleMarketing;
  const panel=document.createElement('section');
  panel.id='valle-privacy-banner';
  panel.setAttribute('aria-label','Preferências de privacidade');
  panel.hidden=true;
  panel.innerHTML=`
    <div class="valle-privacy-heading">
      <h2>Privacidade e cookies</h2>
      <button type="button" class="valle-close" data-action="close" aria-label="Fechar preferências" hidden>×</button>
    </div>
    <p>Usamos recursos necessários para o site funcionar. Com sua autorização, medimos a navegação e os anúncios. Você pode navegar e falar conosco mesmo sem aceitar.</p>
    <a href="/privacidade">Aviso de privacidade</a>
    <div class="valle-options" hidden>
      <label><span><strong>Necessários</strong><small>Preferências e funcionamento da vitrine.</small></span><span class="valle-always">Sempre ativos</span></label>
      <label><span><strong>Análise de desempenho</strong><small>Registro de visitas e contatos no Supabase e Google Analytics.</small></span><input type="checkbox" name="analytics"></label>
      <label><span><strong>Publicidade</strong><small>Medição de anúncios e remarketing no Google e na Meta.</small></span><input type="checkbox" name="ads"></label>
    </div>
    <div class="valle-privacy-actions">
      <button type="button" data-action="reject" hidden>Rejeitar opcionais</button>
      <button type="button" data-action="accept">Aceitar todos</button>
      <button type="button" data-action="custom" class="valle-custom">Personalizar</button>
      <button type="button" data-action="save" hidden>Salvar preferências</button>
    </div>
    <p class="valle-status" role="status" hidden></p>`;
  document.body.append(panel);
  const field=name=>panel.querySelector('input[name="'+name+'"]');
  const action=name=>panel.querySelector('[data-action="'+name+'"]');
  let lastFocus=null;
  function show(custom=false,opener=null) {
    const c=api.getConsent();
    field('analytics').checked=c.analytics; field('ads').checked=c.ads;
    panel.querySelector('.valle-options').hidden=!custom;
    action('custom').hidden=custom; action('save').hidden=!custom; action('reject').hidden=!custom;
    action('close').hidden=!c.decided;
    panel.querySelector('.valle-status').hidden=true;
    panel.hidden=false;
    if (opener) { lastFocus=opener; action('reject').focus(); }
  }
  function hide() { panel.hidden=true; if(lastFocus) {lastFocus.focus();lastFocus=null;} }
  panel.addEventListener('click',e=>{
    const cmd=e.target.closest('button[data-action]')?.dataset.action;
    if (cmd==='custom') { show(true); action('reject').focus(); }
    if (cmd==='close' && api.getConsent().decided) hide();
    if (cmd==='reject') api.setConsent({analytics:false,ads:false});
    if (cmd==='accept') api.setConsent({analytics:true,ads:true});
    if (cmd==='save') api.setConsent({analytics:field('analytics').checked,ads:field('ads').checked});
  });
  document.addEventListener('click',e=>{
    const opener=e.target.closest('[data-valle-privacy]');
    if (opener) { e.preventDefault(); show(true,opener); }
  });
  panel.addEventListener('keydown',e=>{if(e.key==='Escape' && api.getConsent().decided) hide();});
  document.addEventListener('valle:consent',e=>{
    if (e.detail.saved) hide();
    else {
      const status=panel.querySelector('.valle-status');
      status.textContent='Não foi possível persistir suas preferências. Elas poderão ser solicitadas novamente.';
      status.hidden=false;
    }
  });
  if (!api.getConsent().decided) show();
})();
