"""Optional browser regression: run against an isolated ComfyUI server on 8189."""
import asyncio
import os

from playwright.async_api import async_playwright


async def run():
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(
            executable_path=os.environ.get("CHROME_PATH", "/usr/bin/google-chrome"),
            headless=True, args=["--no-sandbox"])
        try:
            page = await browser.new_page(viewport={"width": 1440, "height": 1000})
            page.set_default_timeout(15000)
            # A new profile shows the host's start screen, which disables the top bar.
            empty = page.get_by_text("Empty workflow", exact=True)
            await page.add_locator_handler(empty, empty.click)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            requests = []
            gb = 2 ** 30
            sample = dict(timestamp=1, cpu_percent=35,
                          ram=dict(used=8 * gb, total=10 * gb, percent=80),
                          gpus=[dict(id="0", name="Test GPU", utilization=75,
                                     memory_used=12 * gb, memory_total=24 * gb, temperature=65)])

            async def respond(route):
                requests.append(route.request.url)
                await route.fulfill(json=sample)

            await page.route("**/vitals/stats", respond)
            await page.goto(os.environ.get("VITALS_TEST_URL", "http://127.0.0.1:8189"))
            top = page.locator(".vitals-top")
            await page.wait_for_selector('.vitals-meters[aria-label*="CPU 35%"]')
            await top.click()
            popup = page.locator(".vitals-popup")
            assert "Last 5 minutes · 0 to 100%" in await popup.inner_text()
            assert "8 of 10 GB used" in await popup.inner_text()
            assert "12.0 of 24 GB used" in await popup.inner_text()
            assert "12.0 GB free" in await popup.inner_text()
            assert await popup.locator(".vitals-ring").all_inner_texts() == ["35%", "80%", "75%", "50%"]
            assert await popup.locator(".vitals-card").count() == 4
            await page.keyboard.press("Escape")
            await popup.wait_for(state="hidden")
            assert await top.evaluate("node => node === document.activeElement")
            await top.click()
            await page.mouse.click(350, 450)
            await popup.wait_for(state="hidden")
            assert await top.evaluate("node => node === document.activeElement")
            setting = """async value => {
                const { app } = await import('/scripts/app.js');
                await app.extensionManager.setting.set('Vitals.Display.TopBar', value);
            }"""
            try:
                await page.evaluate(setting, False)
                await top.wait_for(state="hidden")
                count = len(requests)
                await page.wait_for_timeout(2200)
                assert len(requests) == count, "Polling continued without a visible view"
            finally:
                await page.evaluate(setting, True)
            await top.wait_for(state="visible")
            button = page.get_by_role("button", name="ComfyUI Vitals: system resources", exact=True)
            await button.click()
            panel = page.locator(".vitals-panel")
            await panel.get_by_label("Refresh", exact=True).select_option("1000")
            await page.wait_for_function("document.querySelector('.vitals-panel:not(.vitals-stale)') !== null")
            await page.wait_for_timeout(2200)
            for detached in (False, True):
                if detached:
                    await panel.get_by_role("button", name="Detach", exact=True).click()
                    await panel.locator(".vitals-meters").click()
                details = popup if detached else panel
                paths = details.locator(".vitals-chart path:not(.vitals-area)")
                assert await paths.count() == 4
                before = await paths.evaluate_all("nodes => nodes.map(n => n.getAttribute('d'))")
                assert all("L" in path for path in before), before
                # Inject browser visibility state, retaining the actual frontend and event handlers.
                await page.evaluate("""() => {
                    Object.defineProperty(document, 'hidden', {configurable: true, value: true});
                    document.dispatchEvent(new Event('visibilitychange'));
                }""")
                count = len(requests)
                await page.wait_for_timeout(1300)
                assert len(requests) == count, "Polling continued while hidden"
                assert await paths.evaluate_all("nodes => nodes.map(n => n.getAttribute('d'))") == before
                assert "vitals-stale" in await panel.get_attribute("class")
                await page.evaluate("""() => {
                    Object.defineProperty(document, 'hidden', {configurable: true, value: false});
                    document.dispatchEvent(new Event('visibilitychange'));
                }""")
                await page.wait_for_function("document.querySelector('.vitals-panel:not(.vitals-stale)') !== null")
                after = await paths.evaluate_all("nodes => nodes.map(n => n.getAttribute('d'))")
                assert all(path.count("M") >= 2 for path in after), after
                if detached:
                    await page.keyboard.press("Escape")
            await panel.get_by_role("button", name="Pause", exact=True).click()
            count = len(requests)
            await page.wait_for_timeout(1300)
            assert len(requests) == count, "Top bar continued polling while paused"
            assert not errors, errors
            print("PASS docked/detached visibility: history retained, polling suspended, resume gaps, global pause; no page errors")
        finally:
            await browser.close()


asyncio.run(run())
