import sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
f=instantiateVariableFont(TTFont(sys.argv[1]),{"wght":700})
gs=f.getGlyphSet(); cmap=f.getBestCmap(); upm=f['head'].unitsPerEm
GREEN,AMB,WHITE,SOFT='#065F46','#FBBF24','#FFFFFF','#ECFDF5'
def word(text,size,x0,base,track=-0.015):
    s=size/upm; pen=SVGPathPen(gs); x=x0; ipos=None
    for ch in text:
        g=cmap[ord(ch)]
        if ch=='ı':
            bp=BoundsPen(gs); gs[g].draw(bp); b=bp.bounds
            ipos=(x+(b[0]+b[2])/2*s, base-b[3]*s)
        gs[g].draw(TransformPen(pen,(s,0,0,-s,x,base)))
        x+=gs[g].width*s+track*size
    return pen.getCommands(),x,ipos
def pin(cx,cy,r,col,hole=None):
    p=f'<path d="M{cx:.1f} {cy+r*2.1:.1f} C{cx-r*0.35:.1f} {cy+r*1.35:.1f} {cx-r:.1f} {cy+r*0.75:.1f} {cx-r:.1f} {cy:.1f} A{r} {r} 0 1 1 {cx+r:.1f} {cy:.1f} C{cx+r:.1f} {cy+r*0.75:.1f} {cx+r*0.35:.1f} {cy+r*1.35:.1f} {cx:.1f} {cy+r*2.1:.1f}Z" fill="{col}"/>'
    if hole:p+=f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r*0.4:.1f}" fill="{hole}"/>'
    return p
def mark(bg=GREEN,fg=WHITE):
    sw=58
    return (f'<rect width="512" height="512" rx="116" fill="{bg}"/><g transform="translate(0 40)">'
      f'<path d="M256 292 L372 158 L372 372" stroke="{AMB}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
      f'<path d="M140 372 L140 158 L256 292" stroke="{fg}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
      + pin(372,72,38,AMB,bg)+'</g>')
def svg(w,h,body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="MachiGo">{body}</svg>\n'
out=sys.argv[2]
open(out+'/machigo-icono.svg','w').write(svg(512,512,mark()))
def lockup(col,bg=None):
    d,x,(ix,iy)=word('machıgo',250,450,360)
    body=(f'<rect width="3000" height="512" fill="{bg}"/>' if bg else '')
    body+=f'<g transform="translate(40 76) scale(0.70)">{mark()}</g><path d="{d}" fill="{col}"/>'+pin(ix,iy-62,22,AMB)
    return svg(int(x+50),512,body)
open(out+'/machigo-horizontal.svg','w').write(lockup(GREEN))
open(out+'/machigo-horizontal-fondo-verde.svg','w').write(lockup(WHITE,GREEN))
d,x,(ix,iy)=word('machıgo',250,0,300)
open(out+'/machigo-palabra.svg','w').write(svg(int(x+10),360,f'<path d="{d}" fill="{GREEN}"/>'+pin(ix,iy-62,22,AMB)))
print('ok')
