'use strict';

const $ = id => document.getElementById(id);
const regioes = ['Stonewood', 'Plankerton', 'Canny Valley', 'Twine Peaks'];
const DIA = 86400000;
let dados = null;
let historico = {};
let carregando = false;
let erro = false;
let rotacaoVista = diaUTC();
const memoriaTemporaria = new Map();

function diaUTC(data = new Date()) { return data.toISOString().slice(0, 10); }
function deslocarDia(dia, n) { return diaUTC(new Date(Date.parse(dia + 'T00:00:00Z') + n * DIA)); }
function dataCurta(dia) { return dia.slice(8, 10) + '/' + dia.slice(5, 7); }
function horaBR(valor) {
    return new Intl.DateTimeFormat('pt-BR', {timeZone:'America/Sao_Paulo', dateStyle:'short', timeStyle:'short'}).format(new Date(valor));
}
function numero(valor) { return Number(valor).toLocaleString('pt-BR'); }
function ler(chave, padrao) {
    if(memoriaTemporaria.has(chave)) return memoriaTemporaria.get(chave);
    try { return JSON.parse(localStorage.getItem('vbalerta:' + chave)) ?? padrao; }
    catch { return memoriaTemporaria.get(chave) ?? padrao; }
}
function salvar(chave, valor) {
    memoriaTemporaria.set(chave, valor);
    try { localStorage.setItem('vbalerta:' + chave, JSON.stringify(valor)); }
    catch { /* O site continua utilizável sem armazenamento. */ }
}
function texto(id, valor) { $(id).textContent = valor; }
function node(tag, classe, valor) {
    const el = document.createElement(tag);
    if(classe) el.className = classe;
    if(valor !== undefined) el.textContent = valor;
    return el;
}
function atual() {
    return dados && dados.rotation === diaUTC() && Date.parse(dados.expires_at) > Date.now();
}
function validar(d) {
    if(!d || typeof d.rotation !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.rotation) ||
       !Number.isFinite(Date.parse(d.updated_at)) || !Number.isFinite(Date.parse(d.expires_at)) ||
       !Array.isArray(d.missions) || typeof d.source !== 'string') throw new Error('Dados ainda não disponíveis.');
    if(d.updated_at.slice(0, 10) !== d.rotation || d.expires_at !== deslocarDia(d.rotation, 1) + 'T00:00:00Z' || Date.parse(d.updated_at) > Date.now() + 300000) throw new Error('Rotação inválida.');
    const ids = new Set();
    for(const m of d.missions) {
        if(typeof m.id !== 'string' || ids.has(m.id) || !regioes.includes(m.region) || typeof m.name !== 'string' || typeof m.biome !== 'string' || !Number.isInteger(m.power) || m.power < 1 || !Number.isInteger(m.vbucks) || m.vbucks <= 0) throw new Error('Formato de missão inválido.');
        ids.add(m.id);
    }
    return d;
}
function concluicoes() {
    const lista = ler('concluidas:' + diaUTC(), []);
    return new Set(Array.isArray(lista) ? lista : []);
}
function marcar(id, marcado) {
    if(!atual()) return;
    const feitos = concluicoes();
    if(marcado) feitos.add(id); else feitos.delete(id);
    salvar('concluidas:' + diaUTC(), [...feitos]);
    renderizarMissoes();
    progresso();
}
function limparConcluidasAntigas() {
    for(const chave of memoriaTemporaria.keys()) if(chave.startsWith('concluidas:') && chave !== 'concluidas:' + diaUTC()) memoriaTemporaria.delete(chave);
    try {
        for(let i = localStorage.length - 1; i >= 0; i--) {
            const chave = localStorage.key(i);
            if(chave && chave.startsWith('vbalerta:concluidas:') && chave !== 'vbalerta:concluidas:' + diaUTC()) localStorage.removeItem(chave);
        }
    } catch {}
}
function progresso() {
    if(!atual()) {
        texto('concluidas', '—'); texto('percentual','—'); texto('ganhos','—'); texto('restantes','—'); $('barra').value = 0;
        return;
    }
    const feitos = concluicoes();
    const concluidas = dados.missions.filter(m => feitos.has(m.id));
    const total = dados.missions.length;
    const percentual = total ? Math.round(concluidas.length / total * 100) : 0;
    texto('concluidas', `${concluidas.length} de ${total}`);
    texto('percentual', percentual + '%');
    texto('ganhos', numero(concluidas.reduce((s,m)=>s+m.vbucks,0)));
    texto('restantes', `${total - concluidas.length} pendente(s)`);
    $('barra').value = percentual;
}
function vazio(titulo, descricao) {
    const box = node('div','vazio painel');
    const img = node('img'); img.src = 'assets/vbucks.webp'; img.alt = ''; box.append(img,node('h3','',titulo),node('p','',descricao));
    $('lista').replaceChildren(box);
}
function card(m, feito) {
    const artigo = node('article','missao painel' + (feito ? ' feita' : ''));
    const info = node('div','missao-info');
    info.append(node('span','pl','PODER ' + m.power), node('h3','',m.name), node('p','', m.biome || 'Bioma não informado'));
    if(m.original_name && m.original_name !== m.name) info.append(node('p','',m.original_name));
    const label = node('label','check');
    const check = node('input'); check.type = 'checkbox'; check.checked = feito; check.setAttribute('aria-label','Marcar ' + m.name + ' como concluída');
    check.addEventListener('change',()=>marcar(m.id,check.checked));
    label.append(check,document.createTextNode(feito ? 'Concluída' : 'Marcar como concluída')); info.append(label);
    const recompensa = node('div','recompensa'); const img = node('img'); img.src='assets/vbucks.webp'; img.alt='V-Bucks'; recompensa.append(img,document.createTextNode(numero(m.vbucks)));
    artigo.append(info,recompensa); return artigo;
}
function normalizar(t) { return t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); }
function renderizarMissoes() {
    if(!atual()) { vazio('Missões ainda não confirmadas','Aguardando dados da rotação atual. Não significa que existam zero V-Bucks.'); return; }
    if(!dados.missions.length) { vazio('Nenhuma missão de V-Bucks nesta rotação','Novos alertas podem surgir na próxima rotação. Volte após as 21h.'); return; }
    const feitos = concluicoes();
    const busca = normalizar($('busca').value.trim());
    const regiao = $('regiao').value;
    const lista = dados.missions.filter(m => (regiao === 'todos' || m.region === regiao) &&
        (!$('pendentes').checked || !feitos.has(m.id)) && normalizar([m.name,m.biome,m.region,m.original_name || ''].join(' ')).includes(busca));
    lista.sort((a,b)=>$('ordem').value === 'reward' ? b.vbucks-a.vbucks || a.power-b.power : a.power-b.power || b.vbucks-a.vbucks);
    if(!lista.length) { vazio('Nenhum resultado','Altere os filtros para visualizar outras missões.'); return; }
    $('lista').replaceChildren();
    for(const regiao of regioes) {
        const grupo = lista.filter(m=>m.region === regiao);
        if(!grupo.length) continue;
        const titulo = node('h3','regiao',regiao); titulo.append(node('span','',`${grupo.length} alerta(s)`));
        const cards = node('div','cards'); grupo.forEach(m=>cards.append(card(m,feitos.has(m.id))));
        $('lista').append(titulo,cards);
    }
}
function aviso(mensagem) { $('aviso').hidden = !mensagem; texto('aviso',mensagem || ''); }
function renderizar() {
    const hoje = diaUTC();
    texto('rotacao', `Rotação: ${horaBR(hoje+'T00:00:00Z')} → ${horaBR(deslocarDia(hoje,1)+'T00:00:00Z')} (Brasília)`);
    if(atual()) {
        const total = dados.missions.reduce((s,m)=>s+m.vbucks,0);
        texto('total',numero(total)); texto('quantidade',dados.missions.length);
        texto('status', total ? 'ALERTAS DISPONÍVEIS' : 'SEM ALERTAS DE V-BUCKS');
        $('ponto').classList.toggle('ok',true);
        texto('resumo',total ? `${dados.missions.length} missão(ões) com recompensa de V-Bucks.` : 'Nenhum alerta com V-Bucks confirmado para esta rotação.');
        texto('atualizacao','Fonte atualizada: '+horaBR(dados.updated_at)+' (Brasília)');
        texto('fonte','Última fonte: '+dados.source);
        aviso(erro ? 'Não foi possível consultar novamente. Exibindo o último registro confirmado desta rotação.' : Date.now()-Date.parse(dados.updated_at)>4*3600000 ? 'A fonte não é atualizada há mais de 4 horas. Confira os alertas no jogo.' : '');
    } else {
        texto('total','—'); texto('quantidade','—'); texto('status','AGUARDANDO CONFIRMAÇÃO'); $('ponto').classList.remove('ok');
        texto('resumo','A lista atual ainda não foi confirmada.');
        texto('atualizacao',dados ? 'Último registro (expirado): '+horaBR(dados.updated_at) : 'Última atualização: —');
        texto('fonte',dados ? 'Último registro: '+dados.source : 'Aguardando consulta');
        aviso('A rotação mudou ou a fonte ainda está indisponível. O site consultará novamente em instantes.');
    }
    progresso(); renderizarMissoes(); renderizarHistorico();
}
function renderizarHistorico() {
    const hoje = diaUTC();
    const registros = {...historico};
    if(atual()) registros[hoje] = {total:dados.missions.reduce((s,m)=>s+m.vbucks,0), count:dados.missions.length};
    function metrica(label,inicio,fim) {
        const dias = Math.round((Date.parse(fim)-Date.parse(inicio))/DIA)+1;
        const valores = Object.entries(registros).filter(([d])=>d>=inicio && d<=fim).map(([,r])=>r);
        const el=node('div','metrica painel');
        const valor = node('strong','',valores.length ? numero(valores.reduce((s,r)=>s+r.total,0)) : '—');
        if(valores.length) valor.append(node('span','metrica-unidade',' V-Bucks'));
        let detalhe;
        if(!valores.length) detalhe = 'Sem dados';
        else if(dias === 1) {
            const quantidade = valores[0].count;
            detalhe = quantidade === 0 ? 'Nenhuma missão' : quantidade === 1 ? '1 missão' : `${numero(quantidade)} missões`;
        } else if(valores.length < dias) detalhe = `${valores.length} de ${dias} dias com dados`;
        else detalhe = 'Período completo';
        el.append(node('span','rotulo',label), valor, node('small','',detalhe));
        return el;
    }
    $('metricas').replaceChildren(metrica('HOJE',hoje,hoje),metrica('ONTEM',deslocarDia(hoje,-1),deslocarDia(hoje,-1)),metrica('ÚLTIMOS 7 DIAS',deslocarDia(hoje,-6),hoje),metrica('ÚLTIMOS 30 DIAS',deslocarDia(hoje,-29),hoje),metrica('ESTE ANO',hoje.slice(0,4)+'-01-01',hoje));
    const dias = Array.from({length:14},(_,i)=>deslocarDia(hoje,i-13));
    const max = Math.max(1,...dias.map(d=>registros[d]?.total || 0));
    $('grafico').replaceChildren();
    for(const d of dias) {
        const r = registros[d]; const coluna=node('div','coluna'+(!r?' sem-dado':''));
        coluna.setAttribute('aria-label', `${dataCurta(d)}: ${r ? numero(r.total)+' V-Bucks' : 'sem registro'}`);
        const trilho=node('div','trilho'); if(r) { const b=node('i'); b.style.height=(r.total/max*100)+'%'; trilho.append(b); }
        coluna.append(node('span','valor',r?numero(r.total):'—'),trilho,node('span','dia',dataCurta(d))); $('grafico').append(coluna);
    }
    $('tabela').replaceChildren();
    const ordenados=Object.keys(registros).filter(d=>d<=hoje).sort().reverse();
    if(!ordenados.length) {const tr=node('tr');const td=node('td','','Nenhuma rotação registrada.');td.colSpan=3;tr.append(td);$('tabela').append(tr);}
    for(const d of ordenados) { const tr=node('tr');tr.append(node('td','',d.split('-').reverse().join('/')),node('td','',registros[d].count),node('td','',numero(registros[d].total)));$('tabela').append(tr); }
}
function notificarNovas() {
    if(!atual() || !dados.missions.length || !ler('avisos',false) || !('Notification' in window) || Notification.permission!=='granted') return;
    const chave='notificado:'+dados.rotation;
    if(ler(chave,false)) return;
    try { new Notification('V-Bucks Alerta',{body:`${dados.missions.reduce((s,m)=>s+m.vbucks,0)} V-Bucks em ${dados.missions.length} missão(ões).`,icon:'assets/vbucks.webp'});salvar(chave,true); }
    catch { texto('notificar','Avisos indisponíveis neste navegador'); }
}
async function carregar() {
    if(carregando) return;
    carregando=true; $('atualizar').disabled=true; texto('atualizar','Consultando…'); erro=false;
    const url = '?v='+Date.now();
    try {
        const [d,h] = await Promise.all([fetch('dados/missoes.json'+url,{cache:'no-store'}),fetch('dados/historico.json'+url,{cache:'no-store'})]);
        if(!d.ok) throw new Error('Falha ao ler dados');
        const novos = validar(await d.json());
        dados=novos;
        if(h.ok) {
            try { const bruto=await h.json(); const limpo={};
                for(const [dia,r] of Object.entries(bruto)) if(/^\d{4}-\d{2}-\d{2}$/.test(dia) && r && Number.isInteger(r.total) && r.total>=0 && Number.isInteger(r.count) && r.count>=0) limpo[dia]=r;
                historico=limpo;
            } catch {}
        }
    } catch { erro=true; }
    finally { carregando=false; $('atualizar').disabled=false; texto('atualizar','↻ Atualizar dados'); renderizar(); notificarNovas(); }
}
function relogio() {
    const hoje=diaUTC();
    const segundos=Math.max(0,Math.ceil((Date.parse(deslocarDia(hoje,1)+'T00:00:00Z')-Date.now())/1000));
    texto('contador',[Math.floor(segundos/3600),Math.floor(segundos/60)%60,segundos%60].map(n=>String(n).padStart(2,'0')).join(':'));
    if(hoje!==rotacaoVista) {rotacaoVista=hoje; limparConcluidasAntigas();renderizar();carregar();}
}
function tema() {
    const t=ler('tema','dark')==='light'?'light':'dark';document.documentElement.dataset.theme=t;texto('tema',t==='dark'?'☀':'☾');
}
// V5: troca de tema com transição nativa e alternativa compatível.
let trocaTema = null;
let fimTemaSuave = null;
function alternarTema() {
    if(trocaTema) return;
    const raiz = document.documentElement;
    const aplicar = () => {
        salvar('tema', raiz.dataset.theme === 'dark' ? 'light' : 'dark');
        tema();
    };
    const reduzir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(reduzir) { aplicar(); return; }
    if(typeof document.startViewTransition === 'function' && !document.hidden) {
        raiz.classList.add('tema-nativo');
        let transicao;
        try { transicao = document.startViewTransition(aplicar); }
        catch { raiz.classList.remove('tema-nativo'); aplicar(); return; }
        trocaTema = transicao;
        transicao.finished.catch(() => {}).finally(() => {
            raiz.classList.remove('tema-nativo');
            trocaTema = null;
        });
        return;
    }
    // Suaviza cores e bordas se a API não estiver disponível.
    clearTimeout(fimTemaSuave);
    raiz.classList.add('tema-suave');
    aplicar();
    fimTemaSuave = setTimeout(() => raiz.classList.remove('tema-suave'), 450);
}
// V6: mantém os destinos dos links abaixo do cabeçalho fixo ao rolar.
const cabecalhoFixo = document.querySelector('.topo');
function ajustarAlturaCabecalho() {
    document.documentElement.style.setProperty('--altura-cabecalho', `${Math.ceil(cabecalhoFixo.getBoundingClientRect().height)}px`);
}
ajustarAlturaCabecalho();
if(typeof ResizeObserver === 'function') {
    new ResizeObserver(ajustarAlturaCabecalho).observe(cabecalhoFixo);
}
window.addEventListener('resize', ajustarAlturaCabecalho);

$('tema').addEventListener('click', alternarTema);
$('busca').addEventListener('input',renderizarMissoes);
for(const id of ['regiao','ordem','pendentes']) $(id).addEventListener('change',renderizarMissoes);
$('atualizar').addEventListener('click',carregar);
$('notificar').addEventListener('click',async()=>{
    if(!('Notification' in window)) { texto('notificar','Avisos não suportados'); return; }
    if(ler('avisos',false)) {salvar('avisos',false);texto('notificar','Ativar avisos');return;}
    try {
        if(await Notification.requestPermission()==='granted') {salvar('avisos',true);texto('notificar','Desativar avisos');notificarNovas();}
        else texto('notificar','Permissão não concedida');
    } catch {texto('notificar','Avisos indisponíveis');}
});
if(ler('avisos',false)) texto('notificar','Desativar avisos');
tema(); limparConcluidasAntigas(); relogio(); renderizarHistorico(); carregar();
setInterval(relogio,1000);
setInterval(carregar,120000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){relogio();carregar();}});
