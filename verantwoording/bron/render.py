# python3 figs.py && python3 render.py (Chrome 131 of nieuwer, playwright en het lettertype Open Sans nodig)
import asyncio,os
from playwright.async_api import async_playwright
D=os.path.dirname(os.path.abspath(__file__));UIT=os.path.join(D,'..','verantwoording-buurtlab.pdf')
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--allow-file-access-from-files']);pg=await b.new_page()
    await pg.goto('file://'+os.path.join(D,'body.html'));await pg.wait_for_timeout(800)
    await pg.pdf(path=UIT,print_background=True,prefer_css_page_size=True,tagged=True,outline=True);await b.close()
asyncio.run(main())
from pypdf import PdfReader
r=PdfReader(UIT);print(len(r.pages),'paginas; getagd:',bool(r.trailer['/Root'].get('/MarkInfo')),'taal:',r.trailer['/Root'].get('/Lang'),'titel:',r.metadata.title)
