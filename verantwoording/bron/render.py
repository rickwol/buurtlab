# python3 figs.py && python3 render.py (Chrome, playwright, pypdf en het lettertype Open Sans nodig)
import asyncio,os
H='file://'+os.path.dirname(os.path.abspath(__file__))+'/'
from playwright.async_api import async_playwright
FOOT='''<div style="font-family:'Open Sans',Arial;font-size:7.5pt;color:#5b5870;width:100%;padding:0 20mm 0 24mm;display:flex;justify-content:space-between">
<span>Verantwoording rekenmodel Energie Buurtlab · HvA, Centre of Expertise City Net Zero · concept</span><span style="color:#25167A;font-weight:700"><span class="pageNumber"></span></span></div>'''
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--allow-file-access-from-files'])
    pg=await b.new_page()
    await pg.goto(H+'cover.html');await pg.wait_for_timeout(500)
    await pg.pdf(path='cover.pdf',format='A4',print_background=True,prefer_css_page_size=True)
    await pg.goto(H+'body.html');await pg.wait_for_timeout(800)
    await pg.pdf(path='body.pdf',format='A4',print_background=True,prefer_css_page_size=True,display_header_footer=True,header_template='<span></span>',footer_template=FOOT,margin={'top':'22mm','bottom':'20mm','left':'24mm','right':'20mm'})
    await b.close()
asyncio.run(main())
from pypdf import PdfWriter,PdfReader
w=PdfWriter()
for f in ['cover.pdf','body.pdf']:
  for pgx in PdfReader(f).pages: w.add_page(pgx)
w.add_metadata({'/Title':'Verantwoording rekenmodel Energie Buurtlab','/Author':'Rick Wolbertus, Hogeschool van Amsterdam'})
w.write('../verantwoording-buurtlab.pdf')
print(len(PdfReader('../verantwoording-buurtlab.pdf').pages),'paginas')

for f in ['cover.pdf','body.pdf']: os.remove(f)
