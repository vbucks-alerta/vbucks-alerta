"""Fixtures sintéticas baseadas no formato textual observado; não são alertas reais."""
import unittest
from datetime import datetime, timezone
from atualizar_missoes import parse_hawk, parse_fdb_zero

NOW=datetime(2026,12,17,3,30,tzinfo=timezone.utc)


def pagina(qtd,total,lista):
    return f'''<h2>Today's Missions</h2><div>Updated</div><div>17 Dec 2026 - 03:00 UTC</div>
    <div>Missions</div><div>{qtd}</div><div>V-Bucks</div><div>{total}</div>{lista}'''


class ParserTest(unittest.TestCase):
    def test_zero(self):
        d=parse_hawk(pagina(0,0,'<h2>No V-Bucks Missions Available Today</h2>'),NOW)
        self.assertEqual(d['missions'],[])
        self.assertEqual(d['expires_at'],'2026-12-18T00:00:00Z')

    def test_positivas(self):
        html=pagina(2,100,'''<h2>Canny Valley</h2><span>01</span><article><h3>Evacuate the Shelter</h3><p>Lakeside</p><div>52 Power</div><div>50<img alt="V-Bucks"></div></article>
        <h2>Twine Peaks</h2><article><h3>Retrieve the Data</h3><p>Forest</p><div>100 Power</div><div>50</div></article>''')
        d=parse_hawk(html,NOW)
        self.assertEqual(len(d['missions']),2)
        self.assertEqual(d['missions'][0]['power'],52)
        self.assertEqual(d['missions'][0]['biome'],'À beira do lago')
        self.assertEqual(sum(m['vbucks'] for m in d['missions']),100)

    def test_duplicadas(self):
        card='<article><h3>Evacuate the Shelter</h3><p>Lakeside</p><div>52 Power</div><div>50</div></article>'
        d=parse_hawk(pagina(2,100,'<h2>Canny Valley</h2>'+card*2),NOW)
        self.assertNotEqual(d['missions'][0]['id'],d['missions'][1]['id'])

    def test_nao_aceita_parcial(self):
        with self.assertRaises(ValueError): parse_hawk(pagina(1,50,''),NOW)

    def test_nao_aceita_zero_ambiguo(self):
        with self.assertRaises(ValueError): parse_hawk(pagina(0,0,''),NOW)

    def test_nao_aceita_expirado(self):
        with self.assertRaises(ValueError): parse_hawk(pagina(0,0,'<h2>No V-Bucks Missions Available Today</h2>').replace('17 Dec','16 Dec'),NOW)

    def test_fallback_zero(self):
        d=parse_fdb_zero('<h5>V-Bucks Missions</h5><p>No V-Bucks Missions today</p><p>Missions Expire : 2026-12-18 00:00:00</p>',NOW)
        self.assertEqual(d['missions'],[])

    def test_fallback_expirado(self):
        with self.assertRaises(ValueError):parse_fdb_zero('<h5>V-Bucks Missions</h5><p>No V-Bucks Missions today</p><p>Missions Expire : 2026-12-17 00:00:00</p>',NOW)

if __name__=='__main__': unittest.main()
