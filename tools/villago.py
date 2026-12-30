#!/usr/bin/env python3
"""Genera el código de VillaGo a partir del de MachiGo (colores, nombres y claves). Uso: tools/villago.py archivo...  (de app/ a villago/)"""
import re,sys,colorsys
HEX=dict(l.split() for l in '''03160f 040e1f
03251b 04162c
033d2d 062a52
04291f 051b36
04332a 052a52
04372a 041f3d
04382a 062b52
052e24 0a1a33
06110d 060d18
063b2c 0a2e5c
064e3b 083a6e
065f46 0b4a8b
0a4f3b 083a6e
0a7a55 0b4a8b
0b1f17 0a1a33
0b2a20 0b2240
0b2b22 0b1f3a
0b3b30 072f5b
0b4a38 0b3a6b
0b4a3a 0a3462
0b6b4c 0b4a8b
0b6e4f 0b4a8b
0b7a56 1766b5
0b7a5a 1366b8
0b8a63 1b74cc
0d1c17 0c1626
0e7a57 1463b5
0e7a6b 14609c
0fa06e 2f7fd1
0fa573 1e78cf
10b981 3b82f6
12211c 0b1626
12a06f 2f7fd1
12a173 1d78d4
12b07a 3b8fe0
17352b 12304f
1c3329 1c2a40
1d64b0 083a6e
2b1d00 2b1400
2e2508 2e1a08
4a6359 4a5a70
4b5a54 4b5563
4b5f57 4b586a
5ee0a8 7fb8f5
6ee7b7 93c5fd
78350f 7c2d12
8a5a00 8a3a00
92400e 9a3412
9cb8ae 9db3cc
9db8ac 9dadc4
a7e8cb a9cdf5
a7f3d0 bfdbfe
d97706 d2620c
f59e0b f0700f
f5b21b ea6c0a
fbbf24 ff8a1f
fcd34d fdba74
fde68a fed7aa
fef3c7 ffedd5
fef6dc fff1e3
ffc928 ff8a1f
ffc72e ff8a1f
ffd04d ffae4d
ffd66b ffb672
ffdd73 ffb066
ffe27a ffd08a
ffe9a8 ffddbb
fff0c2 ffe8d2
fffbeb fff7ed
fff3b0 ffe0bd
ecfdf5 eff6ff
073628 0a2c58'''.split('\n'))
KEEP={'16a34a','22c55e','15803d','25d366','166534','dcfce7','bbf7d0','f97316'}   # verde de «correcto», WhatsApp
def shift(r,g,b):
    h,l,s=colorsys.rgb_to_hls(r/255,g/255,b/255); d=h*360
    if s<.06: return None
    if 138<=d<=186: h=(212 if l<.75 else 211)/360
    elif 40<=d<=52: h=27/360
    else: return None
    return tuple(round(v*255) for v in colorsys.hls_to_rgb(h,l,s))
def hx(m):
    a=m.group(1); k=a.lower()
    if len(k)==3: k=''.join(c*2 for c in k)
    if k in KEEP: return m.group(0)
    if k in HEX: return '#'+HEX[k].upper()
    c=shift(*(int(k[i:i+2],16) for i in (0,2,4))); return '#%02X%02X%02X'%c if c else m.group(0)
def rg(m):
    c=tuple(map(int,m.group(2).split(','))); k='%02x%02x%02x'%c; n=None
    if k not in KEEP: n=tuple(int(HEX[k][i:i+2],16) for i in (0,2,4)) if k in HEX else shift(*c)
    return m.group(1)+','.join(map(str,n))+m.group(3) if n else m.group(0)
TXT=[('MACHIGO_','VILLAGO_'),('https://machig0.github.io/MACHIGO/app/','https://machig0.github.io/MACHIGO/villago/'),('machig0.github.io/MACHIGO/?','machig0.github.io/MACHIGO/villago/?'),
 ('MachiGo','VillaGo'),('MachiPuntos','VillaPuntos'),('MachiPunto','VillaPunto'),("'machigo-","'villago-"),("'machigo'","'villago'"),('machigo','villago'),('mg_','vg_'),*[('vg_'+k,'mg_'+k) for k in ('pm_','name','telegram','whatsapp')],("'mg-","'vg-"),('Machi ','Villi '),
 ('Machiques de Perijá','Villa del Rosario'),('Machiques','Villa del Rosario')]
def brand(s,code=True):
    s=re.sub(r'#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b(?![0-9a-zA-Z_-])',hx,s)
    s=re.sub(r'(rgba?\()(\s*\d+\s*,\s*\d+\s*,\s*\d+)(\s*[,)])',rg,s)
    for a,b in TXT: s=s.replace(a,b)
    return s.replace('machig0.github.io/VILLAGO','machig0.github.io/MACHIGO')

# ---- Lo propio de La Villa: (archivo, texto ya con marca VillaGo, reemplazo). Si un texto no aparece, el programa avisa y no escribe.
VF=open(__file__.replace('villago.py','villago_tarifas.txt')).read().split('=====\n')
LOGO=('M256 292 372 158V372','M262 366 362 168'),('M140 372V158L256 292','M150 168 262 366')
P={'app.js':[
 ('b>…/MACHIGO/?ref=','b>…/villago/?ref=',0),(' del Reto, el inglés',' del inglés',0),
 ('href="emergencia.html"','href="../app/emergencia.html?villa"'),
 ("bbox=-73.0,9.7,-72.1,10.5","bbox=-72.6,10.0,-72.0,10.6"),
 (re.compile(r"// Zona de moto: fuera de estos.*?\nconst rate = ",re.S),VF[0]+'const rate = '),
 (re.compile(r"/\* Zonas \(igual que public\.zone_of\).*?\nfunction locate\(\)",re.S),"// La Villa es una sola zona\nconst ZNAME = {}, zoneOf = () => 'mq', myZone = () => 'mq', saveHomeZone = () => {};\nfunction locate()"),
 (', staff, home_zone',', staff'),
 ('Tiendas de tu zona','Tiendas de la Villa'),('Todavía no hay tiendas en tu zona','Todavía no hay tiendas con productos'),
 ("${t.zone === 'sj' ? 'tu zona' : 'Villa del Rosario'}",'la Villa'),
 ("price = q ? q.total : estPrice(S.veh, k)","price = q ? q.total : estPrice(S.veh, k)"),
 ("estPrice(v, distKm(S.origin, ll), 'viaje')","estPrice(v, distKm(S.origin, ll), 'viaje', S.fares, S.settings || {}, outOf(S.origin, ll))"),
 ("estPrice(v, k, 'viaje')","estPrice(v, k, 'viaje', S.fares, S.settings || {}, outOf(S.origin, ll))"),
 ("const BRAND = 'VillaGo', ZONES = ['Villa del Rosario', 'Villa del Rosario (zona rural)', 'Villa del Rosario', 'Otra'];","const BRAND = 'VillaGo', ZONES = ['Villa del Rosario', 'Villa del Rosario (zona rural)', 'Machiques', 'Otra'];"),
 ("fx(x.minimum).replace","fx(x.short_price != null ? x.short_price : x.minimum).replace"),
 ("' + fx(f.minimum)","' + fx(f.short_price != null ? f.short_price : f.minimum)",0),
 (re.compile(r"const welcomeOn = \(\) => .*?;\n"),"const welcomeOn = () => false; // cupón de bienvenida retirado el 18/12/2026\n"),
 (re.compile(r"\$\{!sOn && !S\.code && !S\.history\.some\(x => x\.status === 'completado'\) && Date\.now\(\) < WELCOME_UNTIL \?"),"${!sOn && !S.code && welcomeOn() ?"),
 (re.compile(r"\$\{S\.history\.some\(x => x\.status === 'completado'\) \|\| Date\.now\(\) >= WELCOME_UNTIL \?"),"${!welcomeOn() ?"),
 ("VILLA DEL ROSARIO50","VILLA50",0),("MACHIQUES50","VILLA50"),("MACHIQUES10","VILLA10"),('RICHARD','PAULA',0),
 (re.compile(r"""h \+= `<form id="ffare" class="pl">.*?      </div></details><details class="pd fs"><summary><span class="pd-x"><b>Tasa y comisión""",re.S),VF[1].rstrip('\n')+"\n      </div></details><details class=\"pd fs\"><summary><span class=\"pd-x\"><b>Tasa y comisión"),
 ('<b>Zona de moto</b><small>Radios guardados</small>','<b>Zona de la Villa</b><small>Hasta dónde llega la tarifa normal</small>'),
 ('Desde el 21/12 las motos no tienen límite de zona: se puede pedir moto a cualquier sitio. Estos radios ya no bloquean nada.','Fuera de estos radios se cobra la tarifa de “Fuera de la Villa” (por kilómetro). Motos y carros pueden salir.'),
 (re.compile(r"""</div></details><details class="pd fs"><summary><span class="pd-x"><b>Pedido grande</b>.*?(?=</div></details><details class="pd fs"><summary><span class="pd-x"><b>Cobro a conductores)""",re.S),''),
 (re.compile(r"\n\s*big_order_items: Math\.min.*?big_order_usd: .*?\),(?=\n)"),''),("game_public: !!F.get('game_public'), ",''),
 (re.compile(r"\.\.\.S\.fares\.map\(x => sb\.from\('fares'\)\.update\(\{.*?\}\)\.eq\('vehicle_type', x\.vehicle_type\)\),"),VF[2].strip()),
 ("  } else if (f.id === 'ffare') {\n","  } else if (f.id === 'ffare') {\n"+VF[3]),
 ("Machi<b>Go</b>","Villa<b>Go</b>"),
 ("ptile('goview', 't', 'bus', 'b', 'Líneas', 'Buseta y carro')","ptile('goview', 't', 'bus', 'b', 'Terminal', 'Muy pronto')"),
 ("${isAdm() || (S.settings && S.settings.game_public) ? ptile('game'","${false ? ptile('game'"),
 ("!GC && 'gc'","!GC && 'gc', 'clave'"),
 ("link: 'https://machig0.github.io/MACHIGO/villago/?amigo='","link: 'https://machig0.github.io/MACHIGO/villago/?amigo='"),
 ('Todo Villa del Rosario en una app','Toda la Villa en una app'),
 ('Esto es lo que hay hoy en Villa del Rosario','Esto es lo que hay hoy en la Villa'),
 ("$('#maps","$('#maps",0),
 ("distKm, nightPct, nightTxt })","distKm, nightPct, nightTxt, inVilla })"),
 *[(a,b,0) for a,b in LOGO]],
'ingles.js':[('Mascota «Machi»','Mascota «Villi»')],
'vitrina.js':[("APP_URL = 'https://machig0.github.io/MACHIGO/'","APP_URL = 'https://machig0.github.io/MACHIGO/villago/'"),("fillText('machig0.github.io/MACHIGO'","fillText('machig0.github.io/MACHIGO/villago'"),('10.0605, -72.5530','10.3225, -72.3160'),('|| [10.0617, -72.5525]','|| [10.3225, -72.316]'),('st.dest = [10.068, -72.545]','st.dest = [10.326, -72.312]'),
 ('negocios de Villa del Rosario','negocios de la Villa',0),('Vitrina de Villa del Rosario','Vitrina de la Villa')],
'conducir.js':[(re.compile(r"// Pedidos por hora del último mes.*?HMAX = 35;",re.S),'const HRS = null; // en la Villa todavía hay pocos viajes para saber la mejor hora'),
 ("const h = new Date().getHours(), pk = h >= 19 && h < 23;\n",'\n'),
 (re.compile(r"\$\{pk \? 'Es la mejor hora.*?'\}"),'Te avisamos con sonido apenas alguien pida.'),
 (re.compile(r'\n    <div class="cd-hr" role="img".*?<span>11 pm</span></div>'),'')],
'index.html':[*[(a,b) for a,b in LOGO],
 ('<span style="--i:0">M</span><span style="--i:1">a</span><span style="--i:2">c</span><span style="--i:3">h</span><span style="--i:4">i</span>','<span style="--i:0">V</span><span style="--i:1">i</span><span style="--i:2">l</span><span style="--i:3">l</span><span style="--i:4">a</span>'),
 ('¡Feliz Año Nuevo, Villa del Rosario!','¡Feliz Año Nuevo, la Villa!'),
 *[(f'<script src="{x}.js"></script>\n','') for x in ('historias','reto','intercom','reparto','giftcards')]],
'sw.js':[*[(f"'{x}.js', ",'') for x in ('historias','reto','intercom','reparto','giftcards')],
 (", 'icons/icon-maskable-192.png', 'icons/icon-maskable-512.png'",'')]}
ARCH='app.js vitrina.js conducir.js index.html sw.js styles.css ruta.js amigos.js amigos.css programar.js panel.js panel.css premios.js lista.js lista.css escaner.js escaner.css ingles.js ingles-data.js helado/index.html helado/piezas.js'.split()   # propios de La Villa: terminal.js visita.js portadas.js config.js places.js calles.js manifest pv/ icons/ img/
def gen(f):
    s=brand(open('app/'+f).read())
    for x in P.get(f,[]):
        a,b=x[:2]; n=len(a.findall(s)) if hasattr(a,'findall') else s.count(a)
        if not n and len(x)<3: raise SystemExit(f'{f}: ya no aparece → {str(a)[:110]}')
        s=a.sub(lambda m:b,s) if hasattr(a,'sub') else s.replace(a,b)
    if f=='sw.js': s=re.sub(r"'villago-v\d+'",re.search(r"'villago-v\d+'",open('villago/sw.js').read()).group(0),s)
    return s
if __name__=='__main__':
    import os
    L=sys.argv[1:] or ARCH; R={f:gen(f) for f in L}
    for f,s in R.items(): os.makedirs(os.path.dirname('villago/'+f) or '.',exist_ok=True); open('villago/'+f,'w').write(s)
    print(len(R),'archivos')
