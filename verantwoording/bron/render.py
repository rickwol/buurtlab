# python3 figs.py && python3 render.py (Chrome 131 of nieuwer, playwright en het lettertype Open Sans nodig)
# Zet het officiele logo (compact) en de payoff als logo-hva.svg en payoff-hva.svg in deze map: ze komen dan vanzelf op de omslag.
# Vraag ze op via huisstijl@hva.nl; het logo en de payoff mogen niet worden nagemaakt.
import asyncio,os
from playwright.async_api import async_playwright
D=os.path.dirname(os.path.abspath(__file__));UIT=os.path.join(D,'..','verantwoording-buurtlab.pdf')
async def main():
  s=open(os.path.join(D,'body.html')).read()
  for merk,f,h,alt in (('<!--LOGO-->','logo-hva.svg','27.257mm','Hogeschool van Amsterdam'),('<!--PAYOFF-->','payoff-hva.svg','27.257mm','Creating Tomorrow')):
    if os.path.exists(os.path.join(D,f)): s=s.replace(merk,f'<img src="{f}" alt="{alt}" style="height:{h}">')
    else: print('ontbreekt:',f)
  t=os.path.join(D,'_druk.html');open(t,'w').write(s)
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--allow-file-access-from-files']);pg=await b.new_page()
    await pg.goto('file://'+t);await pg.wait_for_timeout(800)
    await pg.pdf(path=UIT,print_background=True,prefer_css_page_size=True,tagged=True,outline=True);await b.close()
  os.remove(t)
asyncio.run(main())
from pypdf import PdfReader
r=PdfReader(UIT);print(len(r.pages),'paginas; getagd:',bool(r.trailer['/Root'].get('/MarkInfo')),'taal:',r.trailer['/Root'].get('/Lang'),'titel:',r.metadata.title)
