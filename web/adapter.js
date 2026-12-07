/*
 * Adaptador do Sistema de Prontuários para rodar fora do Claude.
 * Liga as telas ao Supabase (banco na nuvem, em tempo real), cuida do login,
 * dos downloads e da impressão (direta no programa instalado; janela no navegador).
 * As telas usam window.APP.use(nome), com a mesma interface da versão anterior.
 */
(function () {
  'use strict';
  const CFG = window.PRONTUARIOS_CONFIG || {};
  const BRIDGE = window.prontuarios || null; // existe só dentro do programa instalado
  const $ = (s) => document.querySelector(s);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------------- tela de login ----------------
  function telaLogin(msg) {
    return new Promise((resolve) => {
      let box = $('#loginBox');
      if (!box) {
        box = document.createElement('div');
        box.id = 'loginBox';
        box.innerHTML = `<style>
#loginBox[hidden]{display:none}
#loginBox{position:fixed;inset:0;z-index:50;background:var(--bg,#fff);display:flex;align-items:center;justify-content:center;padding:20px}
#loginBox form{width:min(400px,100%);display:grid;gap:14px;padding:28px;border:1px solid var(--line,#ddd);border-radius:16px;background:var(--plane,#f4f4f2)}
#loginBox h1{font-size:26px;margin:0}#loginBox p{margin:0;color:var(--mute,#666)}
#loginBox .err{color:var(--bad,#b3261e);font-weight:600;min-height:20px}
</style>
<form novalidate>
  <h1>Prontuários</h1><p>Entre com o e-mail e a senha que o administrador criou para você.</p>
  <label><span>E-mail</span><input name="email" type="email" autocomplete="username" required></label>
  <label><span>Senha</span><input name="senha" type="password" autocomplete="current-password" required></label>
  <p class="err" id="loginErr"></p>
  <button class="btn pri" type="submit">Entrar</button>
  <p style="font-size:14px">Esqueceu a senha? Peça ao administrador para redefinir.</p>
</form>`;
        document.body.appendChild(box);
      }
      box.hidden = false;
      $('#loginErr').textContent = msg || '';
      const f = box.querySelector('form');
      f.elements.email.focus();
      f.onsubmit = async (e) => {
        e.preventDefault();
        const btn = f.querySelector('button');
        btn.disabled = true;
        $('#loginErr').textContent = '';
        const { data, error } = await sb.auth.signInWithPassword({ email: f.elements.email.value.trim(), password: f.elements.senha.value });
        btn.disabled = false;
        if (error) {
          const rede = /fetch|network|Retryable/i.test((error.name || '') + ' ' + (error.message || '')) || error.status === 0;
          $('#loginErr').textContent = rede ? 'Sem conexão com o servidor. Confira a internet e tente de novo.' : 'E-mail ou senha incorretos.';
          return;
        }
        box.hidden = true;
        resolve(data.session);
      };
    });
  }

  if (!window.supabase || !CFG.supabaseUrl || !CFG.supabaseAnonKey || /COLE_AQUI/.test(CFG.supabaseUrl + CFG.supabaseAnonKey)) {
    document.addEventListener('DOMContentLoaded', () => {
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;inset:0;z-index:60;background:#fff;color:#151515;display:flex;align-items:center;justify-content:center;padding:24px;font:17px/1.5 system-ui';
      d.innerHTML = '<div style="max-width:560px"><h1 style="font-size:26px">Sistema ainda não configurado</h1><p>Preencha o endereço e a chave do Supabase no arquivo <b>web/config.js</b> (passo 4 do guia) e publique de novo.</p></div>';
      document.body.appendChild(d);
    });
    window.APP = { use: () => new Promise(() => {}), termosPadrao: () => Promise.resolve({}) };
    return;
  }

  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'prontuarios-sessao' },
  });

  let perfil = null;
  const pronto = (async () => {
    let { data: { session } } = await sb.auth.getSession();
    if (!session) session = await telaLogin();
    for (;;) {
      const { data, error } = await sb.from('perfis').select('id,nome,papel').eq('id', session.user.id).maybeSingle();
      if (!error && data) { perfil = data; break; }
      await sb.auth.signOut();
      session = await telaLogin('Este usuário não tem acesso ao sistema. Fale com o administrador.');
    }
    montarTopo(session.user.email);
    return session;
  })();

  function montarTopo(email) {
    const wrap = $('.top .wrap');
    if (!wrap || $('#userBox')) return;
    const box = document.createElement('div');
    box.id = 'userBox';
    box.style.cssText = 'display:flex;gap:8px;align-items:center;font-size:14px';
    box.innerHTML = `<span class="mute">${esc(perfil.nome || email)}${perfil.papel === 'admin' ? ' · administrador' : ''}</span><button class="btn" type="button" id="bSair">Sair</button>`;
    wrap.appendChild(box);
    $('#bSair').onclick = async () => { await sb.auth.signOut(); location.reload(); };
    const bi = $('#bInstalar');
    if (bi && !BRIDGE && CFG.paginaDownload) {
      bi.hidden = false;
      bi.textContent = 'Baixar o programa (impressão direta)';
      bi.onclick = (e) => { e.stopPropagation(); window.open(CFG.paginaDownload, '_blank', 'noopener'); };
      bi.removeAttribute('data-a');
    }
    if (BRIDGE && CFG.versaoMinimaPrograma && cmpVersao(BRIDGE.versao || '0', CFG.versaoMinimaPrograma) < 0) {
      const av = document.createElement('div');
      av.style.cssText = 'background:#ffe600;color:#151515;padding:10px 16px;text-align:center;font-weight:600';
      av.innerHTML = `Há uma versão nova do programa instalado. <a href="${esc(CFG.paginaDownload || '#')}" target="_blank" rel="noopener" style="color:inherit">Baixe e instale</a> quando puder.`;
      document.body.prepend(av);
    }
  }
  function cmpVersao(a, b) {
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0) ? -1 : 1; }
    return 0;
  }

  // ---------------- banco (mesma interface usada pelas telas) ----------------
  const CHAVE = { pacientes: 'numero', config: 'id', termos: 'id', fechamentos: 'dia' };
  const T = {}; // tabela -> { mapa, ouvintes, carregado, canal }

  function erroBanco(error) {
    if (!error) return null;
    if (error.code === '23505') {
      const e = new Error(/cpf/i.test(error.message + error.details) ? 'Este CPF já está cadastrado em outro prontuário.' : 'Este número de prontuário já está em uso.');
      e.duplicado = true;
      return e;
    }
    if (error.code === '42501' || /row-level security|permission/i.test(error.message)) return Object.assign(new Error('Sem permissão'), { code: 'invalid_argument' });
    return new Error(error.message || 'Erro ao acessar o banco de dados.');
  }

  function docSnap(id, dados) {
    return { id, exists: !!dados, data: () => dados || undefined, metadata: { fromCache: false, hasPendingWrites: false } };
  }
  function colSnap(t) {
    const docs = [...tabela(t).mapa].map(([id, d]) => docSnap(id, d));
    return { docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } };
  }
  function tabela(t) {
    if (!CHAVE[t]) throw new TypeError('Tabela desconhecida: ' + t);
    return T[t] || (T[t] = { mapa: new Map(), ouvintes: new Set(), carregado: false, canal: null });
  }
  function avisar(t) { for (const o of tabela(t).ouvintes) { try { o(); } catch (e) { console.error(e); } } }

  async function carregar(t) {
    const tb = tabela(t), k = CHAVE[t], mapa = new Map();
    for (let i = 0; ; i += 1000) {
      const { data, error } = await sb.from(t).select(`${k},dados`).order(k).range(i, i + 999);
      if (error) throw erroBanco(error);
      for (const r of data) mapa.set(r[k], r.dados);
      if (data.length < 1000) break;
    }
    tb.mapa = mapa;
    tb.carregado = true;
    avisar(t);
  }

  function assinar(t, erro) {
    const tb = tabela(t);
    if (tb.canal) return;
    const k = CHAVE[t];
    tb.canal = sb.channel('rt-' + t)
      .on('postgres_changes', { event: '*', schema: 'public', table: t }, (p) => {
        if (p.eventType === 'DELETE') { const id = p.old && p.old[k]; if (id != null) tb.mapa.delete(id); }
        else if (p.new && p.new[k] != null) tb.mapa.set(p.new[k], p.new.dados);
        avisar(t);
      })
      .subscribe((status) => {
        // ao (re)conectar, recarrega tudo para não perder nada que mudou enquanto estava desconectado
        if (status === 'SUBSCRIBED') carregar(t).catch((e) => erro && erro(e));
      });
  }
  window.addEventListener('online', () => { for (const t in T) if (T[t].canal) carregar(t).catch(() => {}); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') for (const t in T) if (T[t].canal) carregar(t).catch(() => {});
  });

  function partes(path) {
    const [t, id] = String(path).split('/');
    tabela(t);
    return { t, id };
  }

  function docRef(path) {
    const { t, id } = partes(path), k = CHAVE[t], tb = tabela(t);
    return {
      id, path,
      async get() {
        const { data, error } = await sb.from(t).select('dados').eq(k, id).maybeSingle();
        if (error) throw erroBanco(error);
        return docSnap(id, data ? data.dados : null);
      },
      async set(dados) {
        const linha = { [k]: id, dados };
        // prontuários novos nunca sobrescrevem um existente (evita número repetido entre máquinas)
        const q = t === 'pacientes' && !tb.mapa.has(id) ? sb.from(t).insert(linha) : sb.from(t).upsert(linha);
        const { error } = await q;
        if (error) throw erroBanco(error);
        tb.mapa.set(id, t === 'pacientes' ? { ...dados, numero: id } : dados);
        avisar(t);
      },
      async update(campos) {
        if (t !== 'pacientes') {
          const atual = tb.mapa.get(id) || {};
          return this.set({ ...atual, ...campos });
        }
        const { error } = await sb.rpc('atualizar_paciente', { p_numero: id, p_campos: campos });
        if (error) throw erroBanco(error);
        tb.mapa.set(id, { ...(tb.mapa.get(id) || {}), ...campos });
        avisar(t);
      },
      async delete() {
        const { error } = await sb.from(t).delete().eq(k, id);
        if (error) throw erroBanco(error);
        tb.mapa.delete(id);
        avisar(t);
      },
      async acquire() { return { acquired: true }; },
      onSnapshot(next, erro) {
        const f = () => { if (tb.carregado) next(docSnap(id, tb.mapa.get(id))); };
        tb.ouvintes.add(f);
        assinar(t, erro);
        f();
        return () => tb.ouvintes.delete(f);
      },
    };
  }

  function colRef(t) {
    const tb = tabela(t), k = CHAVE[t];
    const consulta = (filtros, lim) => ({
      where(campo, op, valor) { return consulta([...filtros, [campo, op, valor]], lim); },
      limit(n) { return consulta(filtros, n); },
      orderBy() { return consulta(filtros, lim); },
      async get() {
        let q = sb.from(t).select(`${k},dados`);
        for (const [campo, op, valor] of filtros) {
          if (op !== '==') throw new Error('Consulta não suportada');
          q = campo === 'cpf' && t === 'pacientes' ? q.eq('cpf', String(valor).replace(/\D/g, '')) : q.eq(`dados->>${campo}`, valor);
        }
        if (lim) q = q.limit(lim);
        const { data, error } = await q;
        if (error) throw erroBanco(error);
        const docs = data.map((r) => docSnap(r[k], r.dados));
        return { docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: { fromCache: false, hasPendingWrites: false } };
      },
    });
    return {
      path: t,
      doc: (id) => docRef(t + '/' + id),
      ...consulta([], 0),
      onSnapshot(next, erro) {
        const f = () => { if (tb.carregado) next(colSnap(t)); };
        tb.ouvintes.add(f);
        assinar(t, erro);
        f();
        return () => tb.ouvintes.delete(f);
      },
    };
  }

  const db = { doc: docRef, collection: colRef };

  // ---------------- usuário ----------------
  const user = {
    async canEdit() { return !!perfil && perfil.papel === 'admin'; },
    async isOwner() { return !!perfil && perfil.papel === 'admin'; },
    async can() { return true; },
    async id() { const s = await pronto; return s.user.id; },
  };

  // ---------------- downloads ----------------
  const downloads = {
    async save({ filename, data }) {
      if (BRIDGE && BRIDGE.salvarArquivo) {
        let bytes;
        if (typeof data === 'string') bytes = new TextEncoder().encode(data);
        else if (data instanceof Blob) bytes = new Uint8Array(await data.arrayBuffer());
        else bytes = new Uint8Array(data.buffer ? data.buffer : data);
        const ok = await BRIDGE.salvarArquivo(filename, bytes);
        if (!ok) throw Object.assign(new Error('Cancelado'), { code: 'declined' });
        return { status: 'saved' };
      }
      const blob = data instanceof Blob ? data : new Blob([data]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      return { status: 'saved' };
    },
  };

  // ---------------- impressão ----------------
  const pref = (k, padrao) => { try { const v = localStorage.getItem(k); return v === null ? padrao : v; } catch (e) { return padrao; } };
  const desktop = {
    window: {
      async print() {
        if (BRIDGE && BRIDGE.imprimir) {
          const r = await BRIDGE.imprimir({ silencioso: pref('impDireta', '1') !== '0', impressora: pref('impressora', '') });
          if (r && r.erro === 'cancelled') throw Object.assign(new Error('Impressão cancelada'), { cancelado: true });
          if (!r || !r.ok) {
            const motivo = String(r && r.erro || '');
            const msg = /enumerate|no printers|default printer/i.test(motivo) ? 'Nenhuma impressora encontrada. Confira se ela está ligada e instalada neste computador.'
              : /deviceName|invalid/i.test(motivo) ? 'A impressora escolhida não foi encontrada. Escolha outra em Configurações.'
              : 'A impressora não respondeu. Confira se ela está ligada e tente de novo.';
            throw Object.assign(new Error(msg), { amigavel: msg });
          }
          return true;
        }
        window.print();
        return true;
      },
    },
  };

  // escolha de impressora (só no programa instalado)
  document.addEventListener('DOMContentLoaded', async () => {
    const sel = $('#impSel');
    if (!sel) return;
    if (!BRIDGE || !BRIDGE.impressoras) { sel.closest('label').hidden = true; return; }
    try {
      const lista = await BRIDGE.impressoras();
      const salva = pref('impressora', '');
      sel.innerHTML = '<option value="">Impressora padrão do computador</option>' +
        lista.map((p) => `<option value="${esc(p.name)}"${p.name === salva ? ' selected' : ''}>${esc(p.displayName || p.name)}${p.isDefault ? ' (padrão)' : ''}</option>`).join('');
    } catch (e) { /* mantém a padrão */ }
    sel.onchange = () => { try { localStorage.setItem('impressora', sel.value); } catch (e) { /* sem armazenamento */ } };
  });

  // ---------------- termos padrão (ficam no banco, não no código) ----------------
  async function termosPadrao() {
    await pronto;
    const { data, error } = await sb.from('termos_padrao').select('id,titulo,corpo').order('ordem');
    if (error) throw erroBanco(error);
    const o = {};
    for (const r of data) o[r.id] = { titulo: r.titulo, corpo: r.corpo };
    return o;
  }

  // ---------------- atualizações publicadas chegam sozinhas ----------------
  // A cada publicação, o GitHub grava um código novo em versao.txt. Quando ele muda,
  // a tela recarrega sozinha assim que ninguém estiver digitando ou com um formulário aberto.
  let versaoAtual = null, atualizacaoPendente = false;
  const ocupado = () => {
    const a = document.activeElement;
    const formAberto = ['#v-cad', '#v-anam'].some((s) => { const e = $(s); return e && !e.hidden; });
    return (a && a.matches && a.matches('input,textarea,select') && a.id !== 'q') || formAberto || ($('#ov') && !$('#ov').hidden) || !!($('#q') && $('#q').value);
  };
  function avisoAtualizacao() {
    if ($('#avisoAtual')) return;
    const av = document.createElement('div');
    av.id = 'avisoAtual';
    av.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:40;background:#151515;color:#fff;padding:12px 14px;border-radius:12px;display:flex;gap:12px;align-items:center;font-size:15px';
    av.innerHTML = 'Há uma atualização do sistema. <button class="btn" style="background:#ffe600;color:#151515;border-color:#ffe600;min-height:36px">Atualizar agora</button>';
    av.querySelector('button').onclick = () => location.reload();
    document.body.appendChild(av);
  }
  async function verificarVersao() {
    try {
      const r = await fetch('versao.txt?t=' + Date.now(), { cache: 'no-store' });
      if (r.ok) {
        const v = (await r.text()).trim();
        if (versaoAtual === null) versaoAtual = v;
        else if (v && v !== versaoAtual) atualizacaoPendente = true;
      }
    } catch (e) { /* sem internet: tenta depois */ }
    if (atualizacaoPendente) { if (ocupado()) avisoAtualizacao(); else location.reload(); }
  }
  verificarVersao();
  setInterval(verificarVersao, 2 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') verificarVersao(); });

  window.APP = {
    async use(nome) {
      if (nome === 'db') { await pronto; return db; }
      if (nome === 'user') { await pronto; return user; }
      if (nome === 'downloads') return downloads;
      if (nome === 'desktop') return desktop;
      return null;
    },
    termosPadrao,
  };
})();
