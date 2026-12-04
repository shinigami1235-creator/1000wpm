import asyncio, math
from playwright.async_api import async_playwright
def ease(t): return t*t*(3-2*t)
def pose(t):
    if t<1.2: return (math.sin(t*2.2)*8, math.sin(t*1.6)*3)
    if t<2.0: u=ease((t-1.2)/0.8); return (math.sin(1.2*2.2)*8*(1-u)-30*u, 3*math.sin(1.92)*(1-u)+9*u)
    if t<3.2: u=ease((t-2.0)/1.2); return (-30+u*(180+30), 9-u*9)
    if t<4.2: return (180+math.sin((t-3.2)*2.5)*10, math.sin((t-3.2)*2)*3)
    if t<5.4: u=ease((t-4.2)/1.2); return (180+math.sin(2.5)*10*(1-u)+u*(180-math.sin(2.5)*10), 3*math.sin(2)*(1-u)-6*u)
    u=ease(min(1,(t-5.4)/0.8)); return (360-u*0+math.sin((t-5.4)*2)*6*u, -6*(1-u)+2*u)
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':1280,'height':720})
        await pg.goto('http://localhost:8812/tools/cards/?shot&t=3&ry=0')
        await pg.wait_for_function('window.__rendered>=3',timeout=60000)
        n=int(6.4*30)
        for i in range(n):
            ry,rx=pose(i/30)
            r=await pg.evaluate(f'(()=>{{window.__pose=[{ry},{rx}];return window.__rendered}})()')
            await pg.wait_for_function(f'window.__rendered>={r+2}',timeout=20000)
            await pg.screenshot(path=f'/tmp/card/clip/f{i:04d}.png')
        await b.close()
asyncio.run(main())
