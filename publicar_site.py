"""Gera os arquivos estáticos e acrescenta versões de conteúdo às URLs locais."""
from hashlib import sha256
from pathlib import Path
import re
import shutil

RAIZ = Path(__file__).resolve().parent
PUBLIC = RAIZ / 'public'


def versao(conteudo):
    return sha256(conteudo).hexdigest()[:12]


def substituir_urls(texto, urls):
    # Uma passagem só; evita duplicar ?v= em versões anteriores.
    if not urls:
        return texto
    nomes = '|'.join(re.escape(p) for p in sorted(urls, key=len, reverse=True))
    padrao = re.compile(r'(?<![\w/.-])(' + nomes + r')(?:\?v=[\w.-]+)?(?=[\s\'"\)])')
    return padrao.sub(lambda m: m.group(1) + '?v=' + urls[m.group(1)], texto)


def publicar():
    PUBLIC.mkdir(exist_ok=True)
    shutil.copytree(RAIZ / 'dados', PUBLIC / 'dados', dirs_exist_ok=True)
    shutil.copytree(RAIZ / 'assets', PUBLIC / 'assets', dirs_exist_ok=True)
    urls = {
        p.relative_to(PUBLIC).as_posix(): versao(p.read_bytes())
        for p in sorted((PUBLIC / 'assets').rglob('*')) if p.is_file()
    }
    for nome in ('style.css', 'script.js'):
        texto = substituir_urls((RAIZ / nome).read_text(encoding='utf-8'), urls)
        conteudo = texto.encode('utf-8')
        (PUBLIC / nome).write_bytes(conteudo)
        urls[nome] = versao(conteudo)
    html = substituir_urls((RAIZ / 'index.html').read_text(encoding='utf-8'), urls)
    (PUBLIC / 'index.html').write_text(html, encoding='utf-8')
    (PUBLIC / '.nojekyll').touch()
    print('Site preparado. CSS:', urls['style.css'], '| JS:', urls['script.js'])


if __name__ == '__main__':
    publicar()
