"""Leitura de páginas públicas de rastreadores STW; não usa credenciais Epic.
Não transforma falhas de rede, HTML inesperado ou dados expirados em zero alertas.
"""
import hashlib
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser

import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parent
HAWK = 'https://hawkbucks.com/en/vbucks-missions'
FDB = 'https://fortnitedb.com/'
REGIOES = ('Stonewood', 'Plankerton', 'Canny Valley', 'Twine Peaks')
AGENT = 'VBucksAlerta/1.0 (independent personal mission tracker)'
MESES = dict(zip('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(), range(1, 13)))
TRADUCOES = {
    'Fight the Storm': 'Lutar contra a tempestade',
    'Ride the Lightning': 'Cavalgar o relâmpago',
    'Retrieve the Data': 'Recuperar os dados',
    'Retrieve Data': 'Recuperar os dados',
    'Evacuate the Shelter': 'Evacuar o abrigo',
    'Repair the Shelter': 'Reparar o abrigo',
    'Deliver the Bomb': 'Entregar a bomba',
    'Rescue the Survivors': 'Resgatar os sobreviventes',
    'Build the Radar Grid': 'Construir a rede de radares',
    'Destroy the Encampments': 'Destruir os acampamentos',
    'Launch the Rocket': 'Lançar o foguete',
    'Refuel the Homebase': 'Reabastecer a base',
}
BIOMAS = {'Forest':'Floresta', 'City':'Cidade', 'Suburbs':'Subúrbios', 'Industrial Park':'Parque industrial', 'Lakeside':'À beira do lago', 'Desert':'Deserto', 'Tropical':'Tropical', 'Autumn Forest':'Floresta outonal', 'Autumn Foothills':'Colinas outonais', 'Thunder Route 99':'Rota do Trovão 99', 'Grasslands':'Campos'}


def iso(dt):
    return dt.astimezone(timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')


def limpar(s):
    return ' '.join(s.split())


def obter_html(url):
    """Respeita regras publicadas em robots.txt, sem contornar bloqueios."""
    p = urlsplit(url)
    sessao = requests.Session()
    sessao.headers.update({'User-Agent': AGENT, 'Accept-Language': 'en-US,en;q=0.9', 'Accept': 'text/html,application/xhtml+xml'})
    robots = sessao.get(f'{p.scheme}://{p.netloc}/robots.txt', timeout=20)
    if robots.status_code in (401, 403, 429) or robots.status_code >= 500:
        raise ValueError('Não foi possível confirmar as regras de acesso da fonte.')
    if robots.ok:
        regras = RobotFileParser()
        regras.parse(robots.text.splitlines())
        if not regras.can_fetch(AGENT, url):
            raise ValueError('A fonte não permite esta consulta automatizada.')
    resposta = sessao.get(url, timeout=30)
    resposta.raise_for_status()
    return resposta.text


def soup_de(html):
    soup = BeautifulSoup(html, 'html.parser')
    for el in soup(['script', 'style', 'noscript', 'template']):
        el.decompose()
    return soup


def titulo_pt(nome):
    m = re.fullmatch(r'(?:Fight )?Category (\d+) Storm', nome, re.I)
    if m:
        return f'Lutar contra tempestade de categoria {m[1]}'
    return next((v for k,v in TRADUCOES.items() if k.casefold() == nome.casefold()), nome)


def pacote(missoes, instante, fonte, agora):
    if instante.date() != agora.date() or instante > agora + timedelta(minutes=5):
        raise ValueError('A fonte não confirma a rotação UTC atual.')
    fim = datetime.combine(instante.date()+timedelta(days=1), datetime.min.time(), timezone.utc)
    return {'rotation': instante.date().isoformat(), 'updated_at': iso(instante),
            'expires_at': iso(fim), 'source': fonte, 'missions': missoes}


def parse_hawk(html, agora):
    soup = soup_de(html)
    texto = limpar(soup.get_text(' ', strip=True))
    # A seção de missões atuais é separada dos totais históricos.
    match = re.search(r"Today[’']s Missions\b", texto, re.I)
    if not match:
        raise ValueError('Seção de missões atuais não encontrada.')
    secao = texto[match.end():]
    stamp = re.search(r'\bUpdated\s+(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\s*[-–]\s*(\d{2}):(\d{2})\s+UTC', secao)
    if not stamp:
        raise ValueError('Horário de atualização da fonte não encontrado.')
    dia, mes, ano, hora, minuto = stamp.groups()
    instante = datetime(int(ano), MESES[mes.title()], int(dia), int(hora), int(minuto), tzinfo=timezone.utc)
    totais = re.search(r'\bMissions\s+(\d+)\s+V[- ]?Bucks\s+([\d,]+)', secao, re.I)
    if not totais:
        raise ValueError('Total de alertas e V-Bucks não encontrado.')
    quantidade, total = int(totais[1]), int(totais[2].replace(',',''))
    if quantidade == 0:
        if total != 0 or not re.search(r'No V-Bucks Missions Available Today', secao, re.I):
            raise ValueError('Estado de zero missões não confirmado.')
        return pacote([], instante, 'HawkBucks', agora)
    if total <= 0:
        raise ValueError('Total de recompensas inconsistente.')

    # Os títulos h2 identificam as regiões; os h3 identificam cada missão.
    # Para cada título, examinamos o texto logo depois dele até o próximo título.
    # Somente aceitamos a lista se contagem e soma coincidirem com a fonte.
    regiao = None
    missoes = []
    headings = soup.find_all(['h2','h3'])
    for h in headings:
        nome = limpar(h.get_text(' ', strip=True))
        if h.name == 'h2':
            regiao = next((r for r in REGIOES if re.fullmatch(re.escape(r)+r'(?:\s+\d+)?',nome,re.I)),None)
            continue
        if not regiao or not nome:
            continue
        partes = []
        for el in h.next_elements:
            if getattr(el,'name',None) in ('h2','h3'):
                break
            if isinstance(el,str) and el.parent is not h and h not in el.parents:
                partes.append(str(el))
            if len(partes) > 100:
                break
        detalhe = limpar(' '.join(partes))
        m = re.search(r'^(.*?)\s*(\d+)\s*Power\b\s*(\d+)\s*(?:V[- ]?Bucks)?', detalhe, re.I)
        if not m:
            continue
        bioma, poder, recompensa = m.groups()
        bioma = limpar(bioma).strip('·| ')
        poder, recompensa = int(poder), int(recompensa)
        if not (1 <= poder <= 200 and recompensa > 0):
            raise ValueError('Poder ou recompensa fora do formato esperado.')
        chave = '|'.join([regiao,nome,bioma,str(poder),str(recompensa)])
        # Suporta duas missões distintas com os mesmos detalhes visíveis.
        id_missao = hashlib.sha256((chave+'|'+str(sum(x.get('_chave')==chave for x in missoes))).encode()).hexdigest()[:20]
        missoes.append({'id':id_missao,'region':regiao,'name':titulo_pt(nome),'original_name':nome,
                       'biome':BIOMAS.get(bioma,bioma),'power':poder,'vbucks':recompensa,'_chave':chave})
    if len(missoes) != quantidade or sum(m['vbucks'] for m in missoes) != total:
        raise ValueError(f'Leitura incompleta: {len(missoes)}/{quantidade} missões. Não publicar dados parciais.')
    for m in missoes:
        del m['_chave']
    return pacote(missoes, instante, 'HawkBucks', agora)


def parse_fdb_zero(html, agora):
    """Fallback limitado: só aceita zero explícito e vencimento da rotação atual.
    Não inventa detalhes de alertas positivos quando a fonte principal falha.
    """
    texto = limpar(soup_de(html).get_text(' ',strip=True))
    if not re.search(r'V-Bucks Missions\s+No V-Bucks Missions today',texto,re.I):
        raise ValueError('FortniteDB não confirma zero alertas.')
    m = re.search(r'Missions Expire\s*:\s*(\d{4}-\d{2}-\d{2})\s+00:00:00',texto,re.I)
    if not m or m[1] != (agora.date()+timedelta(days=1)).isoformat():
        raise ValueError('FortniteDB não confirma o vencimento atual.')
    return pacote([],agora,'FortniteDB (zero confirmado na consulta)',agora)


def escrever_json(caminho, dados):
    temp = caminho.with_suffix('.tmp')
    temp.write_text(json.dumps(dados,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    temp.replace(caminho)


def main():
    agora=datetime.now(timezone.utc)
    try:
        dados=parse_hawk(obter_html(HAWK),agora)
    except Exception as erro:
        print(f'Fonte principal indisponível: {erro}',file=sys.stderr)
        try:
            dados=parse_fdb_zero(obter_html(FDB),agora)
        except Exception as erro2:
            print(f'Fonte alternativa indisponível: {erro2}',file=sys.stderr)
            return 1
    pasta=ROOT/'dados'
    arquivo=pasta/'historico.json'
    historico=json.loads(arquivo.read_text(encoding='utf-8')) if arquivo.exists() else {}
    # Um registro por rotação; novas consultas atualizam a mesma data.
    historico[dados['rotation']]={'total':sum(m['vbucks'] for m in dados['missions']), 'count':len(dados['missions'])}
    escrever_json(pasta/'missoes.json',dados)
    escrever_json(arquivo,dict(sorted(historico.items())))
    print(f"{dados['rotation']}: {len(dados['missions'])} missões / {historico[dados['rotation']]['total']} V-Bucks — {dados['source']}")
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
