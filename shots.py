"""本地截图脚本：python3 shots.py（需先 npm run dev）"""
import asyncio
from playwright.async_api import async_playwright

B = "http://127.0.0.1:8787"
OUT = "/home/user/Doubao/chats/38459930498102018/baishi/shots"
JZ, JS = "JZ-BMNAF-01", "JS-BMNAF-01"


async def main():
    async with async_playwright() as pw:
        br = await pw.chromium.launch(executable_path="/usr/local/bin/chromium", args=["--no-sandbox"])

        async def login(pg, u):
            await pg.goto(B, wait_until="networkidle")
            await pg.fill("#lg-user", u)
            await pg.fill("#lg-pw", u)
            await pg.click("#lg-btn")
            await pg.wait_for_timeout(1000)

        async def shot(user, hash_, file, w=1440, h=900):
            ctx = await br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, locale="zh-CN")
            pg = await ctx.new_page()
            await login(pg, user)
            if hash_:
                await pg.evaluate("h=>location.hash=h", hash_)
                await pg.wait_for_timeout(1100)
            await pg.wait_for_timeout(400)
            await pg.screenshot(path=f"{OUT}/{file}")
            print("ok", file)
            await ctx.close()

        for w, h, f in [(1440, 900, "01-login-desktop.png"), (390, 844, "02-login-mobile.png")]:
            ctx = await br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, locale="zh-CN")
            pg = await ctx.new_page()
            await pg.goto(B, wait_until="networkidle")
            await pg.wait_for_timeout(500)
            await pg.screenshot(path=f"{OUT}/{f}")
            print("ok", f)
            await ctx.close()

        await shot(JS, "#/home", "03-home-family-mobile.png", 390, 844)
        await shot(JZ, "#/home", "04-home-bookkeeper-desktop.png")
        await shot(JZ, "#/expenses", "05-expenses-desktop.png")
        await shot(JZ, "#/gifts", "06-gifts-mobile.png", 390, 844)
        await shot(JZ, "#/redpacket", "07-redpacket-mobile.png", 390, 844)
        await shot(JS, "#/days", "08-days-family-mobile.png", 390, 844)
        await shot(JZ, "#/export", "09-export-ipad.png", 834, 1112)
        await shot("admin", "#/admin", "10-admin-desktop.png")

        # 礼金录入弹窗（手机）
        ctx = await br.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="zh-CN")
        pg = await ctx.new_page(); await login(pg, JZ)
        await pg.evaluate("location.hash='#/gifts'"); await pg.wait_for_timeout(1200)
        await pg.click("[data-add]"); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f"{OUT}/11-gift-form-mobile.png"); print("ok 11")
        await ctx.close()

        # 打印预览（总结算单）
        ctx = await br.new_context(viewport={"width": 1100, "height": 900}, device_scale_factor=2, locale="zh-CN")
        pg = await ctx.new_page(); await login(pg, JZ)
        await pg.evaluate("location.hash='#/export'"); await pg.wait_for_timeout(1200)
        await pg.click("[data-pall]"); await pg.wait_for_timeout(500)
        await pg.emulate_media(media="print"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f"{OUT}/12-print-summary.png", full_page=True); print("ok 12")
        await ctx.close()

        # 支出录入表单（桌面）
        ctx = await br.new_context(viewport={"width": 1100, "height": 900}, device_scale_factor=2, locale="zh-CN")
        pg = await ctx.new_page(); await login(pg, JZ)
        await pg.evaluate("location.hash='#/expenses'"); await pg.wait_for_timeout(1200)
        await pg.click("[data-add]"); await pg.wait_for_timeout(500)
        await pg.fill("#f-name", "中华烟"); await pg.fill("#f-qty", "6"); await pg.fill("#f-price", "650")
        await pg.wait_for_timeout(300)
        await pg.screenshot(path=f"{OUT}/13-expense-form.png"); print("ok 13")
        await ctx.close()
        await br.close()


asyncio.run(main())
